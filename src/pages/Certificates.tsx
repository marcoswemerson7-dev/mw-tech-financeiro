import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Bot, Building2, Download, ExternalLink, Eye, FileStack, FolderArchive, HardDrive, History, Loader2,
  PlayCircle, Puzzle, RefreshCw, Search, ShieldCheck, Trash2, UploadCloud, X,
} from "lucide-react";
import LegacyCertificateFolder from "../components/certidoes/LegacyCertificateFolder";
import {
  base64ToBytes, daysToExpire, effectiveStatus, emitCertificates, getCompanyArchive, getOverview, getPdfBytes, isValidCnpj,
  lookupCompany, maskCnpj, persistResult, saveCompany, SetupRequiredError, sha256Hex, STATUS_LABEL, uploadManualPdf,
  type CatalogItem, type CertStatus, type Company, type EmitResult, type HistoryEntry, type Overview, type StoredDocument,
} from "../services/certidoes";
import { assistedEmit, detectAssistant, type AssistantInfo } from "../services/certidoes-assistente";
import { buildZip, downloadBlob, fileName, mergePdfs, type PdfEntry } from "../services/certidoes-pdf";
import {
  aoEventoDaExtensao, cancelarSolicitacao, confirmarRecebimento, detectarExtensao, EXTENSAO_ATIVA, EXTENSAO_ZIP, solicitarEmissao,
  type ExtensaoDocumento, type ExtensaoInfo, type ExtensaoStatus,
} from "../services/certidoes-extensao";
import { listarDocumentosLocais, marcarArquivado, removerDocumentoLocal, salvarDocumentoLocal, type DocumentoLocal } from "../services/certidoes-local";
import { cnpjAceito, verificarCnpjNoPdf, type VerificacaoCnpj } from "../services/pdf-cnpj";

const STATUS_CLS: Record<CertStatus, string> = {
  aguardando: "border-slate-200 bg-slate-50 text-slate-600",
  consultando: "border-sky-200 bg-sky-50 text-sky-700",
  emitida: "border-emerald-200 bg-emerald-50 text-emerald-700",
  negativa: "border-emerald-200 bg-emerald-50 text-emerald-700",
  positiva_efeito_negativa: "border-teal-200 bg-teal-50 text-teal-700",
  positiva: "border-rose-200 bg-rose-50 text-rose-700",
  vencida: "border-rose-200 bg-rose-50 text-rose-700",
  intervencao: "border-amber-200 bg-amber-50 text-amber-800",
  indisponivel: "border-orange-200 bg-orange-50 text-orange-700",
  pendente: "border-slate-200 bg-white text-slate-500",
};
const REGULAR: CertStatus[] = ["negativa", "positiva_efeito_negativa", "emitida"];

const dateBR = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T12:00:00" : iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
};
const dateTimeBR = (iso?: string) => {
  const d = new Date(iso || "");
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};
const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

type RecentCompany = { cnpj: string; razaoSocial: string; municipio: string; uf: string; consultedAt: string };
const RECENT_KEY = "mw-certidoes-recent-companies-v1";
function readRecent(): RecentCompany[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.cnpj === "string" && isValidCnpj(x.cnpj) && typeof x.razaoSocial === "string" && typeof x.consultedAt === "string").slice(0, 100) : [];
  } catch { return []; }
}

type Live = Record<string, EmitResult & { pendingArchive?: boolean }>;
type ViewerDoc = { nome: string; orgao: string; cnpj: string; emissao: string; situacao: CertStatus; sha256: string; codigo: string; pendente?: boolean; local?: boolean };
type Viewer = { url: string; name: string; doc: ViewerDoc } | null;

function StatusPill({ status, assisted = false }: { status: CertStatus; assisted?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-black ${STATUS_CLS[status]}`}>
      {status === "consultando" && <Loader2 size={11} className="animate-spin" />}
      {status === "intervencao" ? (assisted ? "Emissão assistida" : "Emissão manual necessária") : STATUS_LABEL[status]}
    </span>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
      <strong className={`text-lg font-black ${tone}`}>{value}</strong>
    </div>
  );
}

/** Classifica um documento arquivado para o painel de regularidade. */
function bucketOf(doc: StoredDocument) {
  const status = effectiveStatus(doc);
  const days = daysToExpire(doc.validade);
  if (status === "vencida") return "vencida";
  if (status === "positiva") return "pendente";
  if (status === "intervencao") return "intervencao";
  if (status === "pendente" || status === "indisponivel" || status === "aguardando") return "pendente";
  if (doc.arquivo_id && days !== null && days <= 30) return "vencendo";
  if (REGULAR.includes(status)) return "regular";
  return "pendente";
}

export default function Certificates() {
  const [recent, setRecent] = useState<RecentCompany[]>(readRecent);
  const [recentSearch, setRecentSearch] = useState("");
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [cnpjInput, setCnpjInput] = useState("");
  const [inputError, setInputError] = useState("");
  const [company, setCompany] = useState<Company | null>(null);
  const [cnpj, setCnpj] = useState("");
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [docs, setDocs] = useState<StoredDocument[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [overview, setOverview] = useState<Overview>({ companies: [], documents: [], notifications: [] });
  const [live, setLive] = useState<Live>({});
  const [loading, setLoading] = useState(false);
  const [emittingAll, setEmittingAll] = useState(false);
  const [bulkBusy, setBulkBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [archiveWarning, setArchiveWarning] = useState("");
  const [viewer, setViewer] = useState<Viewer>(null);
  const [uploadFor, setUploadFor] = useState<CatalogItem | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showLegacy, setShowLegacy] = useState(false);
  const [assistant, setAssistant] = useState<AssistantInfo | null>(null);
  const [extensao, setExtensao] = useState<ExtensaoInfo | null>(null);
  /** Solicitações da extensão, uma por documento pedido (controle individual). */
  const [solicitacoes, setSolicitacoes] = useState<Record<string, ExtensaoStatus>>({});
  /** Documentos recebidos guardados neste navegador (visualização/download mesmo sem Supabase). */
  const [locais, setLocais] = useState<DocumentoLocal[]>([]);
  const [captura, setCaptura] = useState<{ localId: string; verificacao: VerificacaoCnpj; fonte: string } | null>(null);
  /** Documento recebido para um CNPJ que não está aberto na tela. */
  const [recebidoFora, setRecebidoFora] = useState<{ cnpj: string; nome: string } | null>(null);
  const cnpjRef = useRef("");
  const catalogRef = useRef<CatalogItem[]>([]);
  cnpjRef.current = cnpj;
  catalogRef.current = catalog;
  /** PDFs recebidos nesta sessão (disponíveis mesmo se o arquivamento falhar). */
  const livePdfs = useRef(new Map<string, Uint8Array>());
  const pdfCache = useRef(new Map<string, Uint8Array>());

  const refreshOverview = useCallback(async () => {
    try { setOverview(await getOverview()); setArchiveWarning(""); }
    catch (e) { setArchiveWarning(errMsg(e, "Arquivo de certidões indisponível.")); }
  }, []);
  useEffect(() => { void refreshOverview(); }, [refreshOverview]);
  useEffect(() => {
    let active = true;
    const check = async () => { const info = await detectAssistant(); if (active) setAssistant(info); };
    void check();
    const timer = window.setInterval(() => { void check(); }, 5000);
    window.addEventListener("focus", check);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, []);
  useEffect(() => () => { if (viewer) URL.revokeObjectURL(viewer.url); }, [viewer]);

  // ---------- Extensão MW Certidões ----------
  const recarregarLocais = useCallback(async (digits: string) => {
    try { const rows = await listarDocumentosLocais(digits); if (cnpjRef.current === digits) setLocais(rows); return rows; }
    catch { return []; }
  }, []);

  const receberDaExtensao = useCallback(async (d: ExtensaoDocumento) => {
    const item = catalogRef.current.find((c) => c.id === d.tipo);
    const nome = item?.nome || d.nome;
    const atual = cnpjRef.current === d.cnpj;
    const recusar = async (motivo: string) => {
      await confirmarRecebimento(d.requestId, motivo).catch(() => undefined);
      if (atual) setLive((cur) => ({ ...cur, [d.tipo]: { tipo: d.tipo, status: "intervencao", detalhe: `Documento recusado: ${motivo}` } }));
      setError(`${nome}: documento recusado — ${motivo}`);
    };
    const bytes = base64ToBytes(d.pdf);
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") return recusar("o arquivo recebido não é um PDF.");
    const sha = await sha256Hex(bytes);
    if (sha !== d.sha256) return recusar("o hash SHA-256 não confere com o capturado no portal.");
    let verificacao = await verificarCnpjNoPdf(bytes, d.cnpj);
    if (verificacao.resultado === "divergente") return recusar(verificacao.detalhe);
    if (!cnpjAceito(verificacao) && d.verificacaoPagina) {
      verificacao = { resultado: "confirmado", detalhe: "Título do documento e CNPJ conferidos na página oficial no momento da captura.", encontrados: [] };
    }
    const local: DocumentoLocal = {
      id: d.requestId, requestId: d.requestId, cnpj: d.cnpj, tipo: d.tipo, nome, pdf: new Blob([bytes as BlobPart], { type: "application/pdf" }),
      sha256: sha, tamanho: bytes.length, fonte: d.fonte, metodo: d.metodo, recebidoEm: new Date(d.capturadoEm || Date.now()).toISOString(),
      verificacao: { resultado: verificacao.resultado, detalhe: verificacao.detalhe }, arquivado: false,
    };
    try { await salvarDocumentoLocal(local); }
    catch (e) {
      // Sem cópia local, a extensão mantém o documento e reenviará depois.
      setError(`${nome}: não foi possível guardar o documento neste navegador (${errMsg(e, "erro")}). A extensão manterá a cópia.`);
      return;
    }
    await confirmarRecebimento(d.requestId).catch(() => undefined);
    if (atual) {
      livePdfs.current.set(d.tipo, bytes);
      setLive((cur) => ({ ...cur, [d.tipo]: { tipo: d.tipo, status: "emitida", sha256: sha, emissao: local.recebidoEm, detalhe: `Recebido pela extensão (${d.fonte}). ${verificacao.detalhe}`, pendingArchive: true } }));
      void recarregarLocais(d.cnpj);
      if (item) { setCaptura({ localId: local.id, verificacao, fonte: d.fonte }); setUploadFor(item); }
    } else {
      setRecebidoFora({ cnpj: d.cnpj, nome });
    }
  }, [recarregarLocais]);

  useEffect(() => {
    let ativo = true;
    const detectar = async () => {
      const info = await detectarExtensao();
      if (!ativo) return;
      setExtensao(info);
      if (info) setSolicitacoes((cur) => ({ ...cur, ...Object.fromEntries(info.solicitacoes.map((r) => [r.requestId, r])) }));
    };
    const parar = aoEventoDaExtensao((ev) => {
      if (ev.evento === "pronta") { void detectar(); return; }
      if (ev.evento === "documento") { void receberDaExtensao(ev.dados); return; }
      const r = ev.dados;
      setSolicitacoes((cur) => ({ ...cur, [r.requestId]: r }));
      if (r.cnpj !== cnpjRef.current) return;
      if (r.status === "aberta" || r.status === "cnpj_preenchido" || r.status === "documento_capturado") {
        setLive((cur) => ({ ...cur, [r.tipo]: { tipo: r.tipo, status: "consultando", detalhe: r.detalhe } }));
      } else if (r.status === "cancelada" || r.status === "expirada" || r.status === "erro") {
        setLive((cur) => cur[r.tipo]?.status === "consultando" ? { ...cur, [r.tipo]: { tipo: r.tipo, status: "intervencao", detalhe: r.detalhe } } : cur);
      }
    });
    void detectar();
    const timer = window.setInterval(() => { void detectar(); }, 10000);
    window.addEventListener("focus", detectar);
    return () => { ativo = false; parar(); window.clearInterval(timer); window.removeEventListener("focus", detectar); };
  }, [receberDaExtensao]);

  const runExtensao = async (item: CatalogItem) => {
    setError("");
    try {
      const r = await solicitarEmissao(item.id, cnpj);
      setSolicitacoes((cur) => ({ ...cur, [r.requestId]: r }));
      setLive((cur) => ({ ...cur, [item.id]: { tipo: item.id, status: "consultando", detalhe: r.detalhe } }));
    } catch (e) { setError(errMsg(e, "Não foi possível abrir o portal pela extensão.")); }
  };

  const cancelarExtensao = async (r: ExtensaoStatus) => {
    try {
      const atualizado = await cancelarSolicitacao(r.requestId);
      setSolicitacoes((cur) => ({ ...cur, [r.requestId]: atualizado }));
      setLive((cur) => { const next = { ...cur }; if (next[r.tipo]?.status === "consultando") delete next[r.tipo]; return next; });
    } catch (e) { setError(errMsg(e, "Falha ao cancelar a solicitação.")); }
  };

  const viewLocal = async (d: DocumentoLocal) => {
    const item = catalog.find((c) => c.id === d.tipo);
    await openViewer(new Uint8Array(await d.pdf.arrayBuffer()), { nome: d.nome, orgao: item?.orgao || "", cnpj: d.cnpj, emissao: d.recebidoEm, situacao: "emitida", sha256: d.sha256, codigo: "", pendente: !d.arquivado, local: true });
  };
  const arquivarLocal = async (d: DocumentoLocal) => {
    const item = catalog.find((c) => c.id === d.tipo);
    if (!item) return;
    livePdfs.current.set(d.tipo, new Uint8Array(await d.pdf.arrayBuffer()));
    setCaptura({ localId: d.id, verificacao: { resultado: d.verificacao.resultado as VerificacaoCnpj["resultado"], detalhe: d.verificacao.detalhe, encontrados: [] }, fonte: d.fonte });
    setUploadFor(item);
  };
  const removerLocal = async (d: DocumentoLocal) => {
    if (!window.confirm(d.arquivado ? "Remover a cópia deste navegador? O documento continua arquivado no Supabase." : "Este documento ainda não foi arquivado no Supabase. Remover a cópia deste navegador mesmo assim?")) return;
    await removerDocumentoLocal(d.id).catch(() => undefined);
    void recarregarLocais(d.cnpj);
  };

  const reloadArchive = useCallback(async (digits: string): Promise<StoredDocument[] | null> => {
    try {
      const archive = await getCompanyArchive(digits);
      setDocs(archive.documents); setHistory(archive.history); setArchiveWarning("");
      return archive.documents;
    } catch (e) {
      setArchiveWarning(e instanceof SetupRequiredError ? e.message + " Os PDFs recebidos continuam disponíveis nesta tela e na lista “Recebidos neste navegador”." : errMsg(e, "Falha ao carregar o arquivo."));
      return null;
    }
  }, []);

  const consult = async (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (loading || emittingAll || bulkBusy || Object.values(live).some((x) => x.status === "consultando")) return;
    if (!isValidCnpj(digits)) { setInputError("Informe um CNPJ válido."); return; }
    setInputError(""); setError(""); setNotice(""); setLoading(true); setLive({}); setDocs([]); setHistory([]); setLocais([]);
    livePdfs.current.clear();
    setCnpj(digits); setCnpjInput(maskCnpj(digits));
    try {
      const data = await lookupCompany(digits);
      setCompany(data.company);
      setCatalog(data.catalog);
      if (data.warning) setNotice(data.warning + " Os emissores estaduais e municipais dependem desses dados.");
      if (data.company) {
        const found = data.company;
        const item: RecentCompany = { cnpj: digits, razaoSocial: found.razaoSocial, municipio: found.municipio, uf: found.uf, consultedAt: new Date().toISOString() };
        const updated = [item, ...readRecent().filter((x) => x.cnpj !== digits)].slice(0, 100);
        setRecent(updated);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(updated)); } catch { /* mantém a lista na sessão */ }
        void saveCompany(found).catch(() => undefined);
      }
      const remotos = await reloadArchive(digits);
      // Documentos recebidos neste navegador: os ainda não arquivados (ou com o Supabase fora do ar) ficam visíveis na tabela.
      const recebidos = await recarregarLocais(digits);
      const vistos = new Set<string>();
      const restaurados: Live = {};
      for (const d of recebidos) {
        if (vistos.has(d.tipo)) continue;
        vistos.add(d.tipo);
        const remoto = remotos?.find((r) => r.tipo === d.tipo);
        if (remotos && d.arquivado && remoto?.arquivo_id) continue;
        livePdfs.current.set(d.tipo, new Uint8Array(await d.pdf.arrayBuffer()));
        restaurados[d.tipo] = { tipo: d.tipo, status: "emitida", sha256: d.sha256, emissao: d.recebidoEm, detalhe: `Cópia guardada neste navegador (${d.fonte}).`, pendingArchive: !d.arquivado };
      }
      if (Object.keys(restaurados).length) setLive((cur) => ({ ...restaurados, ...cur }));
    } catch (e) {
      setError(errMsg(e, "Não foi possível consultar o CNPJ."));
      setCompany(null); setCatalog([]);
    } finally { setLoading(false); }
  };

  const savedCompanies = useMemo(() => {
    const map = new Map<string, RecentCompany>();
    for (const row of overview.companies) map.set(row.cnpj, { ...row, consultedAt: "" });
    for (const row of recent) map.set(row.cnpj, row);
    return Array.from(map.values()).sort((a, b) => b.consultedAt.localeCompare(a.consultedAt) || a.razaoSocial.localeCompare(b.razaoSocial));
  }, [overview.companies, recent]);
  const recentFiltered = savedCompanies.filter((row) => {
    const q = recentSearch.trim().toLocaleLowerCase("pt-BR");
    return !q || [row.razaoSocial, maskCnpj(row.cnpj), row.cnpj, row.municipio, row.uf].join(" ").toLocaleLowerCase("pt-BR").includes(q);
  });
  const switchingBlocked = loading || emittingAll || Boolean(bulkBusy) || Object.values(live).some((x) => x.status === "consultando");
  const docByTipo = useMemo(() => new Map(docs.map((d) => [d.tipo, d])), [docs]);

  const rowStatus = (item: CatalogItem): CertStatus => {
    const l = live[item.id];
    if (l?.status === "consultando") return "consultando";
    const doc = docByTipo.get(item.id);
    if (l && livePdfs.current.has(item.id)) return l.status;
    if (doc?.arquivo_id) return effectiveStatus(doc);
    if (l) return l.status;
    if (doc) return doc.situacao;
    if (item.modo === "automatico") return "aguardando";
    return item.implantado ? "intervencao" : "pendente";
  };

  /** Emite no servidor; mostra o PDF imediatamente e arquiva (PDF privado, hash, histórico) em seguida. */
  const runEmit = async (tipos?: string[]) => {
    if (!cnpj) return;
    const targets = tipos ? catalog.filter((c) => tipos.includes(c.id)) : catalog;
    const automatic = targets.filter((c) => c.modo === "automatico" || c.id === "simples" || c.id === "sintegra");
    if (!automatic.length) return;
    setError("");
    setLive((cur) => ({ ...cur, ...Object.fromEntries(automatic.map((c) => [c.id, { tipo: c.id, status: "consultando" as CertStatus, detalhe: "Consultando o órgão emissor..." }])) }));
    try {
      const { results, requestId } = await emitCertificates(cnpj, automatic.map((c) => c.id));
      const pdfByTipo = new Map<string, Uint8Array>();
      for (const r of results) if (r.pdf) pdfByTipo.set(r.tipo, base64ToBytes(r.pdf));
      for (const r of results) {
        const bytes = r.pdf ? pdfByTipo.get(r.tipo) : r.pdfDe ? pdfByTipo.get(r.pdfDe) : undefined;
        if (bytes) livePdfs.current.set(r.tipo, bytes);
      }
      setLive((cur) => ({ ...cur, ...Object.fromEntries(results.map((r) => [r.tipo, { ...r, pdf: undefined, pendingArchive: livePdfs.current.has(r.tipo) }])) }));

      const owner = { cnpj, razaoSocial: company?.razaoSocial || "" };
      const ordered = [...results].sort((a, b) => Number(Boolean(b.pdf)) - Number(Boolean(a.pdf)));
      const failures: string[] = [];
      for (const r of ordered) {
        const item = catalog.find((c) => c.id === r.tipo);
        if (!item || !(r.pdf || r.pdfDe || r.consulta || r.status === "indisponivel")) continue;
        try {
          await persistResult({
            company: owner, item, situacao: r.status, detalhe: r.detalhe, consulta: r.consulta, origem: "automatica", requestId,
            pdf: r.pdf ? pdfByTipo.get(r.tipo) : undefined, sha256: r.sha256, reuseFrom: r.pdfDe,
            emissao: r.emissao, validade: r.validade, codigoAutenticidade: r.codigoAutenticidade,
            periodicidade: item.modo === "automatico" ? 1 : 30,
          });
          setLive((cur) => cur[r.tipo] ? { ...cur, [r.tipo]: { ...cur[r.tipo], pendingArchive: false } } : cur);
        } catch (e) {
          failures.push(`${item.nome}: ${errMsg(e, "falha ao arquivar")}`);
          if (e instanceof SetupRequiredError) break;
        }
      }
      if (failures.length) setArchiveWarning("PDF recebido e disponível para visualização, mas o arquivamento está pendente — " + failures[0]);
      await reloadArchive(cnpj);
      void refreshOverview();
    } catch (e) {
      const message = errMsg(e, "Falha na emissão.");
      setError(message);
      setLive((cur) => ({ ...cur, ...Object.fromEntries(automatic.map((c) => [c.id, { tipo: c.id, status: "indisponivel" as CertStatus, detalhe: message }])) }));
    }
  };

  const emitAll = async () => { setEmittingAll(true); try { await runEmit(); } finally { setEmittingAll(false); } };

  /** Emissão assistida: o assistente local abre o portal, preenche o CNPJ e captura o PDF após o usuário resolver o CAPTCHA. */
  const runAssisted = async (item: CatalogItem) => {
    setError("");
    setLive((cur) => ({ ...cur, [item.id]: { tipo: item.id, status: "consultando", detalhe: "Assistente aberto no seu computador: resolva o CAPTCHA/login no navegador e conclua a emissão." } }));
    try {
      const { pdf, fonte } = await assistedEmit(item.id, cnpj);
      livePdfs.current.set(item.id, pdf);
      setLive((cur) => ({ ...cur, [item.id]: { tipo: item.id, status: "emitida", detalhe: `PDF oficial capturado (${fonte}). Informe a situação e a validade.`, pendingArchive: true } }));
      setUploadFor(item);
    } catch (e) {
      setLive((cur) => ({ ...cur, [item.id]: { tipo: item.id, status: "intervencao", detalhe: errMsg(e, "Emissão assistida não concluída.") } }));
    }
  };

  const bytesFor = async (tipo: string, doc?: StoredDocument) => {
    const fresh = livePdfs.current.get(tipo);
    if (fresh) return fresh;
    if (!doc?.arquivo_id) throw new Error("PDF não disponível.");
    const cached = pdfCache.current.get(doc.arquivo_id);
    if (cached) return cached;
    const bytes = await getPdfBytes(doc.arquivo_id);
    pdfCache.current.set(doc.arquivo_id, bytes);
    return bytes;
  };

  const openViewer = async (bytes: Uint8Array, doc: ViewerDoc) => {
    setViewer({ doc, name: fileName(doc.cnpj, doc.nome, doc.emissao), url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })) });
  };

  const viewRow = async (item: CatalogItem) => {
    const doc = docByTipo.get(item.id);
    try {
      const bytes = await bytesFor(item.id, doc);
      const l = live[item.id];
      const pending = livePdfs.current.has(item.id) && Boolean(l?.pendingArchive);
      await openViewer(bytes, {
        nome: item.nome, orgao: item.orgao, cnpj, emissao: l?.emissao || doc?.emissao || "", situacao: rowStatus(item),
        sha256: l?.sha256 || doc?.sha256 || "", codigo: doc?.codigo_autenticidade || "", pendente: pending,
      });
    } catch (e) { setError(errMsg(e, "Não foi possível abrir o PDF.")); }
  };

  const downloadRow = async (item: CatalogItem) => {
    try {
      const doc = docByTipo.get(item.id);
      downloadBlob(new Blob([await bytesFor(item.id, doc) as BlobPart], { type: "application/pdf" }), fileName(cnpj, item.nome, live[item.id]?.emissao || doc?.emissao));
    } catch (e) { setError(errMsg(e, "Falha no download.")); }
  };

  const hasPdf = (item: CatalogItem) => livePdfs.current.has(item.id) || Boolean(docByTipo.get(item.id)?.arquivo_id);
  const withPdf = catalog.filter(hasPdf);

  const collect = async (unique: boolean): Promise<PdfEntry[]> => {
    const seen = new Set<string>();
    const out: PdfEntry[] = [];
    for (const item of withPdf) {
      const doc = docByTipo.get(item.id);
      const bytes = await bytesFor(item.id, doc);
      const key = livePdfs.current.has(item.id) ? (live[item.id]?.sha256 || item.id) : (doc?.sha256 || item.id);
      if (unique && seen.has(key)) continue;
      seen.add(key);
      out.push({ name: fileName(cnpj, item.nome, live[item.id]?.emissao || doc?.emissao), bytes });
    }
    return out;
  };

  const zipAll = async () => {
    setBulkBusy("zip");
    try {
      const entries = await collect(false);
      const manifest = [
        "Central de Certidões — MW TECH CONTROL", `CNPJ: ${maskCnpj(cnpj)}`, `Razão social: ${company?.razaoSocial || ""}`, `Gerado em: ${new Date().toLocaleString("pt-BR")}`, "",
        ...withPdf.map((item) => {
          const doc = docByTipo.get(item.id);
          return `${item.nome} | ${item.orgao} | emissão ${dateBR(live[item.id]?.emissao || doc?.emissao)} | validade ${dateBR(doc?.validade)} | ${STATUS_LABEL[rowStatus(item)]} | SHA-256 ${live[item.id]?.sha256 || doc?.sha256 || "—"}`;
        }),
      ].join("\n");
      downloadBlob(await buildZip(entries, manifest), `certidoes_${cnpj}_${new Date().toISOString().slice(0, 10)}.zip`);
    } catch (e) { setError(errMsg(e, "Falha ao gerar o ZIP.")); } finally { setBulkBusy(""); }
  };

  const mergeAll = async () => {
    setBulkBusy("merge");
    try { downloadBlob(await mergePdfs(await collect(true)), `certidoes_unificadas_${cnpj}_${new Date().toISOString().slice(0, 10)}.pdf`); }
    catch (e) { setError(errMsg(e, "Falha ao unificar os PDFs.")); } finally { setBulkBusy(""); }
  };

  // ---------- Painéis ----------
  const companyKpis = useMemo(() => {
    const k = { regular: 0, vencida: 0, vencendo: 0, pendente: 0, intervencao: 0 };
    for (const item of catalog) {
      const status = rowStatus(item);
      const doc = docByTipo.get(item.id);
      const days = daysToExpire(doc?.validade);
      if (status === "vencida") k.vencida++;
      else if (doc?.arquivo_id && days !== null && days <= 30) k.vencendo++;
      else if (REGULAR.includes(status)) k.regular++;
      else if (status === "intervencao") k.intervencao++;
      else k.pendente++;
    }
    return k;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, docs, live]);

  const regularidade = catalog.some((c) => rowStatus(c) === "positiva")
    ? { label: "Registro positivo identificado", cls: "bg-rose-50 text-rose-700 border-rose-200" }
    : companyKpis.vencida || companyKpis.vencendo || companyKpis.pendente || companyKpis.intervencao
      ? { label: "Regularidade em verificação", cls: "bg-amber-50 text-amber-800 border-amber-200" }
      : { label: "Documentos consultados sem pendências", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };

  const globalKpis = useMemo(() => {
    const k = { regular: 0, vencida: 0, vencendo: 0, pendente: 0, intervencao: 0 };
    for (const d of overview.documents) k[bucketOf(d) as keyof typeof k]++;
    return k;
  }, [overview.documents]);

  const alerts = useMemo(() => overview.documents
    .filter((d) => d.arquivo_id && d.validade)
    .map((d) => ({ d, days: daysToExpire(d.validade) as number }))
    .filter((x) => x.days !== null && x.days <= 30)
    .sort((a, b) => a.days - b.days), [overview.documents]);

  return (
    <div className="space-y-5 pb-10">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.18em] text-slate-500">Financeiro</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-[#07182d]">Central de Certidões</h1>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">Informe o CNPJ: o sistema identifica a empresa, seleciona os emissores e emite automaticamente o que os órgãos permitem. Certidões integradas são verificadas todos os dias; as demais ficam sinalizadas para emissão assistida.</p>
        </div>
        <div className="flex flex-col items-start gap-1.5 lg:items-end">
          <span data-testid="extensao-status" className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${extensao ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-500"}`} title="Extensão Chrome MW Certidões (extensions/mw-certidoes)">
            <Puzzle size={13} />{extensao ? `Extensão MW Certidões conectada (v${extensao.versao})` : "Extensão MW Certidões não detectada"}
          </span>
          {assistant && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700" title="Assistente local para portais com CAPTCHA (scripts/assistente-certidoes.mjs)">
              <Bot size={13} />Assistente local conectado (v{assistant.version})
            </span>
          )}
        </div>
      </header>
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        Certidões ainda não emitidas, vencidas ou indisponíveis não comprovam irregularidade fiscal.{" "}
        {extensao
          ? "Com a extensão, o portal oficial abre com o CNPJ preenchido: você resolve o CAPTCHA, emite, e o documento volta para esta tela com o CNPJ conferido."
          : <>Para emitir Cartão CNPJ, Certidão Federal, CNDT e CRF FGTS no seu Chrome e receber o documento aqui, instale a extensão MW Certidões: <a href={EXTENSAO_ZIP} download className="font-bold text-blue-700 hover:underline">baixe o pacote</a>, descompacte, abra <span className="font-mono">chrome://extensions</span>, ative o Modo do desenvolvedor e clique em “Carregar sem compactação”.</>}
      </div>

      {recebidoFora && recebidoFora.cnpj !== cnpj && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <span>{recebidoFora.nome} do CNPJ {maskCnpj(recebidoFora.cnpj)} recebido pela extensão e guardado neste navegador.</span>
          <span className="flex gap-2">
            <button type="button" disabled={switchingBlocked} onClick={() => { const alvo = recebidoFora.cnpj; setRecebidoFora(null); void consult(alvo); }} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-black text-white disabled:opacity-50">Abrir empresa</button>
            <button type="button" onClick={() => setRecebidoFora(null)} className="grid size-7 place-items-center rounded-lg hover:bg-emerald-100" aria-label="Dispensar aviso"><X size={14} /></button>
          </span>
        </div>
      )}

      {overview.documents.length > 0 && (
        <section aria-label="Painel de regularidade" className="grid gap-2 sm:grid-cols-3 xl:grid-cols-5">
          <Kpi label="Regulares" value={globalKpis.regular} tone="text-emerald-700" />
          <Kpi label="Vencidas" value={globalKpis.vencida} tone="text-rose-700" />
          <Kpi label="Vencem em 30 dias" value={globalKpis.vencendo} tone="text-amber-700" />
          <Kpi label="Pendentes" value={globalKpis.pendente} tone="text-slate-700" />
          <Kpi label="Emissão manual/assistida" value={globalKpis.intervencao} tone="text-amber-800" />
        </section>
      )}

      {alerts.length > 0 && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
          <h2 className="flex items-center gap-2 text-sm font-black text-rose-800"><AlertTriangle size={16} />Vencimentos — {alerts.filter((a) => a.days < 0).length} vencida(s), {alerts.filter((a) => a.days >= 0).length} vencendo em até 30 dias</h2>
          <ul className="mt-2 grid gap-1 text-xs text-rose-900 md:grid-cols-2">
            {alerts.slice(0, 8).map(({ d, days }) => (
              <li key={d.id}><button type="button" className="text-left hover:underline" onClick={() => void consult(d.cnpj)}>
                <strong>{d.nome}</strong> — {d.razao_social || maskCnpj(d.cnpj)} · {days < 0 ? `vencida há ${-days} dia(s)` : `vence em ${days} dia(s)`}
              </button></li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void consult(cnpjInput); }}>
          <label className="text-sm font-bold text-slate-600">CNPJ
            <input className="input mt-1 w-56 font-mono" inputMode="numeric" value={cnpjInput} disabled={switchingBlocked}
              onChange={(e) => { setCnpjInput(maskCnpj(e.target.value)); setInputError(""); }} placeholder="00.000.000/0000-00" maxLength={18} required aria-invalid={Boolean(inputError)} />
          </label>
          <button type="submit" disabled={switchingBlocked} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#102a43] px-5 text-sm font-black text-white hover:bg-[#173b5e] disabled:opacity-60">
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}Consultar
          </button>
        </form>
        {inputError && <p role="alert" className="mt-2 text-sm text-rose-700">{inputError}</p>}
        {notice && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-800">{notice}</p>}
        {error && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm font-semibold text-rose-700">{error}</p>}
        {archiveWarning && cnpj && <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-800">{archiveWarning}</p>}

        {cnpj && !loading && (
          <div className="mt-5 grid gap-3 border-t border-slate-100 pt-4 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-50 text-[#102a43]"><Building2 size={20} /></span>
              <div className="min-w-0">
                <p className="truncate font-black text-[#07182d]">{company?.razaoSocial || "Razão social indisponível"}</p>
                <p className="truncate text-xs text-slate-500">{company?.nomeFantasia ? `Nome fantasia: ${company.nomeFantasia}` : "Sem nome fantasia"} · {maskCnpj(cnpj)}</p>
              </div>
            </div>
            <div><span className="block text-xs font-bold text-slate-500">Município / UF</span>{company ? `${company.municipio || "—"} / ${company.uf || "—"}` : "—"}</div>
            <div><span className="block text-xs font-bold text-slate-500">Situação cadastral</span>{company?.situacaoCadastral || "—"}</div>
            {catalog.length > 0 && <div><span className="block text-xs font-bold text-slate-500">Regularidade</span><span className={`mt-0.5 inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-black ${regularidade.cls}`}>{regularidade.label}</span></div>}
          </div>
        )}
      </section>

      {cnpj && !loading && catalog.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <div className="flex flex-wrap gap-1.5 text-[11px] font-black">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">{companyKpis.regular} regular(es)</span>
              <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">{companyKpis.vencida} vencida(s)</span>
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">{companyKpis.vencendo} vencendo</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{companyKpis.pendente} pendente(s)</span>
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">{companyKpis.intervencao} com emissão manual/assistida</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void emitAll()} disabled={emittingAll} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#102a43] px-3 text-xs font-black text-white disabled:opacity-60">
                {emittingAll ? <Loader2 size={14} className="animate-spin" /> : <PlayCircle size={14} />}Emitir todas
              </button>
              <button type="button" onClick={() => void zipAll()} disabled={!withPdf.length || Boolean(bulkBusy)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {bulkBusy === "zip" ? <Loader2 size={14} className="animate-spin" /> : <FolderArchive size={14} />}Baixar todas em ZIP
              </button>
              <button type="button" onClick={() => void mergeAll()} disabled={!withPdf.length || Boolean(bulkBusy)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {bulkBusy === "merge" ? <Loader2 size={14} className="animate-spin" /> : <FileStack size={14} />}Unificar PDFs
              </button>
              <button type="button" onClick={() => setShowHistory(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"><History size={14} />Histórico</button>
              <button type="button" onClick={() => void reloadArchive(cnpj)} title="Atualizar" className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><RefreshCw size={14} /></button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr><th className="px-4 py-2.5">Certidão</th><th className="px-3 py-2.5">Órgão</th><th className="px-3 py-2.5">Emissão</th><th className="px-3 py-2.5">Validade</th><th className="px-3 py-2.5">Situação</th><th className="px-4 py-2.5 text-right">Ações</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {catalog.map((item) => {
                  const doc = docByTipo.get(item.id);
                  const l = live[item.id];
                  const status = rowStatus(item);
                  const days = daysToExpire(doc?.validade);
                  const fresh = livePdfs.current.has(item.id);
                  const emissao = fresh ? l?.emissao : doc?.arquivo_id ? doc.emissao : "";
                  const detail = l?.detalhe || doc?.consulta || (doc?.arquivo_id ? doc.detalhe : "") || item.motivoManual || "";
                  const check = doc?.ultima_consulta ? `Última consulta ${dateTimeBR(doc.ultima_consulta)}${doc.proxima_verificacao ? ` · próxima verificação ${dateBR(doc.proxima_verificacao)}` : ""}` : "";
                  const busy = status === "consultando";
                  const canAuto = item.modo === "automatico";
                  const canExt = !canAuto && Boolean(extensao?.portais.includes(item.id));
                  const canAssist = !canAuto && !canExt && Boolean(assistant?.portais.includes(item.id));
                  const extAtiva = Object.values(solicitacoes).find((r) => r.tipo === item.id && r.cnpj === cnpj && EXTENSAO_ATIVA.includes(r.status));
                  return (
                    <tr key={item.id} className="align-top hover:bg-slate-50/60">
                      <td className="max-w-[360px] px-4 py-2.5">
                        <p className="font-bold text-[#07182d]">{item.nome}{item.opcional && <span className="ml-1 text-[10px] font-semibold text-slate-400">(quando aplicável)</span>}</p>
                        {detail && <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-slate-500" title={detail}>{detail}</p>}
                        {(check || doc?.codigo_autenticidade || (fresh && l?.pendingArchive)) && (
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {fresh && l?.pendingArchive && <span className="mr-1 font-bold text-amber-700">Arquivamento pendente.</span>}
                            {check}
                            {doc?.codigo_autenticidade && <> · código {doc.codigo_autenticidade}{item.urlManual && <> · <a href={item.urlManual} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-700 hover:underline">verificar autenticidade</a></>}</>}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">{item.orgao}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">{emissao ? dateBR(emissao) : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">
                        {doc?.arquivo_id && doc.validade
                          ? <>{dateBR(doc.validade)}{days !== null && <span className={`block text-[10px] ${days < 0 ? "text-rose-600" : days <= 30 ? "text-amber-700" : "text-slate-400"}`}>{days < 0 ? `vencida há ${-days}d` : `${days} dia(s)`}</span>}</>
                          : emissao ? <span className="text-slate-400" title="Documento sem validade oficial: reconsulta periódica">Sem validade oficial</span> : "—"}
                      </td>
                      <td className="px-3 py-2.5"><StatusPill status={status} assisted={canAssist || canExt} /></td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1.5">
                          {canAuto && <button type="button" disabled={busy || emittingAll} onClick={() => void runEmit([item.id])} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-[#102a43] hover:bg-slate-50 disabled:opacity-50"><PlayCircle size={13} />Emitir</button>}
                          {canExt && (extAtiva
                            ? <button type="button" onClick={() => void cancelarExtensao(extAtiva)} title="Cancelar esta solicitação na extensão" className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"><X size={13} />Cancelar</button>
                            : <button type="button" disabled={busy} onClick={() => void runExtensao(item)} title="Abre o portal oficial no seu Chrome com o CNPJ preenchido. Você resolve o CAPTCHA e o documento volta para cá." className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"><Puzzle size={13} />Emitir com a extensão</button>)}
                          {canAssist && <button type="button" disabled={busy} onClick={() => void runAssisted(item)} title="Abre o portal no seu computador, preenche o CNPJ e captura o PDF após você resolver o CAPTCHA" className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"><Bot size={13} />Emitir assistido</button>}
                          {!canAuto && !canAssist && !canExt && item.urlManual && <a href={item.urlManual} target="_blank" rel="noopener noreferrer" title="Emitir manualmente no portal oficial" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-[#102a43] hover:bg-slate-50"><ExternalLink size={13} />Emitir manualmente</a>}
                          <button type="button" disabled={!hasPdf(item)} onClick={() => void viewRow(item)} title="Visualizar" aria-label={`Visualizar ${item.nome}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-30"><Eye size={14} /></button>
                          <button type="button" disabled={!hasPdf(item)} onClick={() => void downloadRow(item)} title="Download" aria-label={`Baixar ${item.nome}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-30"><Download size={14} /></button>
                          {!canAuto && <button type="button" onClick={() => { const l = locais.find((d) => d.tipo === item.id && !d.arquivado); if (l) void arquivarLocal(l); else { setCaptura(null); setUploadFor(item); } }} title="Enviar PDF oficial" aria-label={`Enviar PDF de ${item.nome}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-mw-accent-strong hover:bg-amber-50"><UploadCloud size={14} /></button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500">
            <ShieldCheck size={12} className="mr-1 inline" />Uma certidão só aparece como emitida com o PDF oficial recebido do órgão. Os arquivos ficam privados, separados por CNPJ, com SHA-256 e histórico permanente; versões anteriores são preservadas.
            {company?.fonte && <> Dados cadastrais: {company.fonte}.</>}
          </p>
        </section>
      )}

      {cnpj && !loading && locais.length > 0 && (
        <section data-testid="recebidos-locais" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-4">
            <h2 className="flex items-center gap-2 text-base font-black text-[#07182d]"><HardDrive size={17} />Recebidos neste navegador <span className="text-xs font-semibold text-slate-500">({locais.length})</span></h2>
            <p className="mt-1 text-xs text-slate-500">Cópias dos documentos recebidos pela extensão, guardadas neste computador. Continuam disponíveis para visualizar e baixar mesmo com o arquivo no Supabase fora do ar.</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {locais.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[#07182d]">{catalog.find((c) => c.id === d.tipo)?.nome || d.nome}</p>
                  <p className="text-[11px] text-slate-500">{dateTimeBR(d.recebidoEm)} · {Math.round(d.tamanho / 1024)} KB · {d.fonte} · SHA-256 <span className="font-mono">{d.sha256.slice(0, 12)}…</span></p>
                  <p className={`text-[11px] font-semibold ${d.verificacao.resultado === "confirmado" || d.verificacao.resultado === "raiz" ? "text-emerald-700" : "text-amber-700"}`}>{d.verificacao.detalhe}</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${d.arquivado ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{d.arquivado ? "Arquivado no Supabase" : "Arquivamento pendente"}</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => void viewLocal(d)} title="Visualizar" aria-label={`Visualizar cópia local de ${d.nome}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"><Eye size={14} /></button>
                  <button type="button" onClick={() => downloadBlob(d.pdf, fileName(d.cnpj, d.nome, d.recebidoEm))} title="Download" aria-label={`Baixar cópia local de ${d.nome}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"><Download size={14} /></button>
                  {!d.arquivado && <button type="button" onClick={() => void arquivarLocal(d)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-[#102a43] hover:bg-slate-50"><UploadCloud size={13} />Arquivar</button>}
                  <button type="button" onClick={() => void removerLocal(d)} title="Remover cópia deste navegador" aria-label={`Remover cópia local de ${d.nome}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"><Trash2 size={14} /></button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div><h2 className="flex items-center gap-2 text-base font-black text-[#07182d]"><History size={17} />Empresas consultadas <span className="text-xs font-semibold text-slate-500">({savedCompanies.length})</span></h2><p className="mt-1 text-xs text-slate-500">Selecione uma empresa para consultar novamente. Consultas recentes ficam salvas neste navegador.</p></div>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2"><Search size={15} /><input value={recentSearch} onChange={(e) => setRecentSearch(e.target.value)} placeholder="Buscar razão social ou CNPJ" className="min-w-0 bg-transparent text-sm outline-none" /></label>
        </div>
        <div className="divide-y divide-slate-100">
          {(showAllRecent ? recentFiltered : recentFiltered.slice(0, 5)).map((row) => <div key={row.cnpj} className="flex flex-wrap items-center gap-3 px-4 py-3"><Building2 size={18} className="shrink-0 text-slate-500" /><div className="min-w-0 flex-1"><p className="text-sm font-bold text-[#07182d]">{row.razaoSocial || maskCnpj(row.cnpj)}</p><p className="text-xs text-slate-500">{maskCnpj(row.cnpj)}{row.municipio && " · " + row.municipio + "/" + row.uf}</p></div><span className="text-xs text-slate-500">{row.consultedAt ? "Última consulta: " + dateTimeBR(row.consultedAt) : "Empresa arquivada"}</span><button type="button" disabled={switchingBlocked} onClick={() => void consult(row.cnpj)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#102a43] disabled:opacity-40"><Search size={14} />Consultar</button></div>)}
          {!recentFiltered.length && <p className="p-4 text-center text-sm text-slate-500">{savedCompanies.length ? "Nenhuma empresa encontrada." : "As empresas identificadas nas próximas consultas aparecerão aqui automaticamente."}</p>}
        </div>
        {recentFiltered.length > 5 && <button type="button" onClick={() => setShowAllRecent((v) => !v)} className="w-full border-t border-slate-100 p-3 text-xs font-bold text-[#102a43]">{showAllRecent ? "Mostrar menos" : "Ver todas as empresas (" + recentFiltered.length + ")"}</button>}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <button type="button" onClick={() => setShowLegacy((v) => !v)} className="text-sm font-black text-[#102a43] hover:underline">
          {showLegacy ? "Ocultar" : "Mostrar"} pasta de habilitação da MW TECH (cadastro manual)
        </button>
        {showLegacy && <div className="mt-4"><LegacyCertificateFolder /></div>}
      </section>

      {viewer && (
        <div className="fixed inset-0 z-[95] flex justify-end bg-slate-950/50" role="dialog" aria-modal="true" aria-label={viewer.doc.nome} onClick={() => setViewer(null)}>
          <div className="flex h-full w-full max-w-[1100px] flex-col bg-white shadow-2xl lg:w-[75vw]" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate font-black text-[#07182d]">{viewer.doc.nome}</p>
                <p className="truncate text-[11px] text-slate-500">{viewer.doc.orgao} · emissão {dateTimeBR(viewer.doc.emissao)} · {STATUS_LABEL[viewer.doc.situacao]}{viewer.doc.sha256 && <> · SHA-256 <span className="font-mono">{viewer.doc.sha256.slice(0, 16)}…</span></>}{viewer.doc.codigo && ` · código ${viewer.doc.codigo}`}</p>
                {viewer.doc.pendente && <p className="text-[11px] font-bold text-amber-700">PDF recebido do órgão — arquivamento pendente{viewer.doc.local ? " (cópia guardada neste navegador)" : ""}.</p>}
              </div>
              <div className="flex gap-2">
                <a href={viewer.url} download={viewer.name} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold"><Download size={14} />Download</a>
                <button type="button" onClick={() => setViewer(null)} className="grid size-9 place-items-center rounded-lg border border-slate-200" aria-label="Fechar"><X size={16} /></button>
              </div>
            </div>
            <iframe title={viewer.doc.nome} src={viewer.url} className="min-h-0 w-full flex-1" />
          </div>
        </div>
      )}

      {uploadFor && cnpj && (
        <UploadModal item={uploadFor} company={{ cnpj, razaoSocial: company?.razaoSocial || "" }} captured={livePdfs.current.get(uploadFor.id)}
          captura={captura}
          onClose={() => { setUploadFor(null); setCaptura(null); }}
          onSaved={async () => {
            const tipo = uploadFor.id;
            if (captura) { await marcarArquivado(captura.localId).catch(() => undefined); void recarregarLocais(cnpj); }
            setUploadFor(null); setCaptura(null);
            setLive((cur) => { const next = { ...cur }; delete next[tipo]; return next; });
            livePdfs.current.delete(tipo);
            await reloadArchive(cnpj); void refreshOverview();
          }} />
      )}

      {showHistory && (
        <div className="fixed inset-0 z-[95] flex justify-end bg-slate-950/50" role="dialog" aria-modal="true" aria-label="Histórico" onClick={() => setShowHistory(false)}>
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <p className="font-black text-[#07182d]">Histórico de emissões — {maskCnpj(cnpj)}</p>
              <button type="button" onClick={() => setShowHistory(false)} className="grid size-9 place-items-center rounded-lg border border-slate-200" aria-label="Fechar"><X size={16} /></button>
            </div>
            <ol className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto text-sm">
              {history.length === 0 && <li className="p-5 text-slate-500">{archiveWarning || "Nenhuma emissão registrada."}</li>}
              {history.map((h) => {
                const item = catalog.find((c) => c.id === h.tipo);
                return (
                  <li key={h.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2"><strong className="text-[#07182d]">{item?.nome || h.tipo}</strong><StatusPill status={h.situacao} /></div>
                    <p className="mt-1 text-[11px] text-slate-500">{dateTimeBR(h.created_at)} · {({ manual: "envio manual", assistida: "emissão assistida", agendada: "verificação diária" } as Record<string, string>)[h.origem] || "consulta automática"}{h.validade && ` · validade ${dateBR(h.validade)}`}{h.sha256 && <> · SHA-256 <span className="font-mono">{h.sha256.slice(0, 12)}…</span></>}</p>
                    {h.detalhe && <p className="mt-1 text-xs text-slate-600">{h.detalhe}</p>}
                    {h.arquivo_id && <button type="button" className="mt-1 text-xs font-bold text-blue-700 hover:underline" onClick={async () => {
                      try {
                        const bytes = pdfCache.current.get(h.arquivo_id) || await getPdfBytes(h.arquivo_id);
                        pdfCache.current.set(h.arquivo_id, bytes);
                        await openViewer(bytes, { nome: item?.nome || h.tipo, orgao: item?.orgao || "", cnpj, emissao: h.emissao || h.created_at, situacao: h.situacao, sha256: h.sha256, codigo: h.codigo_autenticidade });
                      } catch (e) { setError(errMsg(e, "Não foi possível abrir esta versão.")); }
                    }}>Ver PDF desta versão</button>}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}

function UploadModal({ item, company, captured, captura, onClose, onSaved }: {
  item: CatalogItem; company: { cnpj: string; razaoSocial: string }; captured?: Uint8Array;
  captura?: { localId: string; verificacao: VerificacaoCnpj; fonte: string } | null;
  onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [situacao, setSituacao] = useState<CertStatus>(item.id === "cartao_cnpj" ? "emitida" : "negativa");
  const [emissao, setEmissao] = useState(() => new Date().toISOString().slice(0, 10));
  const [validade, setValidade] = useState(() => item.validadeDias ? new Date(Date.now() + item.validadeDias * 86400000).toISOString().slice(0, 10) : "");
  const [codigo, setCodigo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [verificacao, setVerificacao] = useState<VerificacaoCnpj | null>(captura?.verificacao || null);
  const [verificando, setVerificando] = useState(() => !captura && Boolean(captured));
  const [confirmo, setConfirmo] = useState(false);
  const [arrastando, setArrastando] = useState(false);

  // Sem captura da extensão, confere o CNPJ do PDF capturado pelo assistente local.
  useEffect(() => {
    if (captura || !captured) return;
    let ativo = true;
    void verificarCnpjNoPdf(captured, company.cnpj).then((v) => { if (ativo) { setVerificacao(v); setVerificando(false); } });
    return () => { ativo = false; };
  }, [captura, captured, company.cnpj]);

  const escolher = async (f: File | null | undefined) => {
    setFile(f || null); setVerificacao(null); setConfirmo(false); setError("");
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") { setError("Selecione a certidão em PDF."); return; }
    setVerificando(true);
    setVerificacao(await verificarCnpjNoPdf(bytes, company.cnpj));
    setVerificando(false);
  };

  const aceito = verificacao ? cnpjAceito(verificacao) : false;
  const divergente = verificacao?.resultado === "divergente";
  const precisaConfirmar = Boolean(verificacao) && !aceito && !divergente;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const source: Blob | null = file || (captured ? new Blob([captured as BlobPart], { type: "application/pdf" }) : null);
    if (!source) { setError("Selecione o PDF oficial."); return; }
    if (verificando) { setError("Aguarde a conferência do CNPJ no documento."); return; }
    if (divergente) { setError("Este PDF é de outro CNPJ e não pode ser arquivado nesta empresa."); return; }
    if (precisaConfirmar && !confirmo) { setError("Confirme que conferiu o CNPJ no documento."); return; }
    setBusy(true); setError("");
    try {
      const viaExtensao = !file && captura;
      await uploadManualPdf({
        company, item, file: source, situacao, emissao, validade, codigoAutenticidade: codigo.trim(), origem: !file && captured ? "assistida" : "manual",
        detalhe: viaExtensao ? `PDF recebido pela extensão MW Certidões — ${captura.fonte}. ${verificacao?.detalhe || ""}`.trim() : undefined,
      });
      await onSaved();
    } catch (err) {
      setError(errMsg(err, "Falha ao arquivar o PDF.") + (captura && !file ? " O documento continua guardado neste navegador e pode ser arquivado depois." : ""));
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[96] grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Arquivar PDF oficial">
      <form onSubmit={submit} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div><h3 className="text-lg font-black text-[#07182d]">{captured ? "Arquivar documento recebido" : "Enviar PDF oficial"}</h3><p className="text-xs text-slate-500">{item.nome} · {item.orgao} · CNPJ {maskCnpj(company.cnpj)}</p></div>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg hover:bg-slate-100" aria-label="Fechar"><X size={16} /></button>
        </div>
        {captured
          ? <p className="rounded-lg bg-emerald-50 p-2 text-xs font-semibold text-emerald-800">{captura ? `Documento recebido pela extensão MW Certidões (${captura.fonte}, ${Math.round(captured.length / 1024)} KB) e já guardado neste navegador.` : `PDF oficial capturado pelo assistente (${Math.round(captured.length / 1024)} KB).`} Confira situação e validade impressas no documento.</p>
          : item.urlManual && <a href={item.urlManual} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline"><ExternalLink size={12} />Abrir portal oficial para emitir</a>}
        {!captured && (
          <label onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastando(false); void escolher(e.dataTransfer.files?.[0]); }}
            className={`block rounded-xl border-2 border-dashed p-3 text-sm font-bold text-slate-600 ${arrastando ? "border-emerald-500 bg-emerald-50" : "border-slate-200"}`}>
            PDF — arraste o arquivo baixado do portal ou selecione
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => void escolher(e.target.files?.[0])} className="mt-1 block w-full text-xs" required={!file} />
          </label>
        )}
        {(verificando || verificacao) && (
          <p data-testid="verificacao-cnpj" className={`rounded-lg p-2 text-xs font-semibold ${verificando ? "bg-slate-50 text-slate-600" : aceito ? "bg-emerald-50 text-emerald-800" : divergente ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
            {verificando ? "Conferindo o CNPJ no documento..." : verificacao?.detalhe}
          </p>
        )}
        {precisaConfirmar && (
          <label className="flex items-start gap-2 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} className="mt-0.5" />
            Conferi visualmente: o documento é do CNPJ {maskCnpj(company.cnpj)}.
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold text-slate-600">Situação
            <select className="input mt-1" value={situacao} onChange={(e) => setSituacao(e.target.value as CertStatus)}>
              <option value="negativa">Negativa</option><option value="positiva_efeito_negativa">Positiva com efeitos de negativa</option>
              <option value="positiva">Positiva</option><option value="emitida">Emitida (consulta/comprovante)</option>
            </select>
          </label>
          <label className="text-sm font-bold text-slate-600">Código de autenticidade
            <input className="input mt-1" value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={120} placeholder="Opcional" />
          </label>
          <label className="text-sm font-bold text-slate-600">Emissão<input type="date" className="input mt-1" value={emissao} onChange={(e) => setEmissao(e.target.value)} required /></label>
          <label className="text-sm font-bold text-slate-600">Validade<input type="date" className="input mt-1" value={validade} onChange={(e) => setValidade(e.target.value)} /></label>
        </div>
        <p className="text-[11px] text-slate-500">{item.validadeDias ? `Validade usual: ${item.validadeDias} dias. Confira a data impressa na certidão.` : "Sem validade oficial conhecida: deixe em branco e o sistema lembrará de reconsultar periodicamente."}</p>
        {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">{captura ? "Arquivar depois" : "Cancelar"}</button>
          <button type="submit" disabled={busy || verificando || divergente} className="inline-flex items-center gap-2 rounded-xl bg-[#102a43] px-5 py-2 text-sm font-black text-white disabled:opacity-60">{busy && <Loader2 size={14} className="animate-spin" />}Arquivar</button>
        </div>
      </form>
    </div>
  );
}
