import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Building2, Download, ExternalLink, Eye, FileStack, FolderArchive, History, Loader2,
  PlayCircle, RefreshCw, Search, ShieldCheck, UploadCloud, X,
} from "lucide-react";
import LegacyCertificateFolder from "../components/certidoes/LegacyCertificateFolder";
import {
  base64ToBytes, daysToExpire, effectiveStatus, emitCertificates, getPdfBytes, isValidCnpj, listCompanies, listDocuments,
  listHistory, lookupCompany, maskCnpj, persistResult, saveCompany, SetupRequiredError, STATUS_LABEL, uploadManualPdf,
  type CatalogItem, type CertStatus, type Company, type EmitResult, type HistoryEntry, type StoredDocument,
} from "../services/certidoes";
import { buildZip, downloadBlob, fileName, mergePdfs, type PdfEntry } from "../services/certidoes-pdf";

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

const dateBR = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
};
const dateTimeBR = (iso?: string) => {
  const d = new Date(iso || "");
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};
const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

type Live = Record<string, EmitResult>;
type Viewer = { title: string; url: string; name: string; doc: StoredDocument } | null;

function StatusPill({ status }: { status: CertStatus }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-black ${STATUS_CLS[status]}`}>
      {status === "consultando" && <Loader2 size={11} className="animate-spin" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

export default function Certificates() {
  const [cnpjInput, setCnpjInput] = useState("");
  const [inputError, setInputError] = useState("");
  const [company, setCompany] = useState<Company | null>(null);
  const [cnpj, setCnpj] = useState("");
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [docs, setDocs] = useState<StoredDocument[]>([]);
  const [allDocs, setAllDocs] = useState<StoredDocument[]>([]);
  const [companies, setCompanies] = useState<Awaited<ReturnType<typeof listCompanies>>>([]);
  const [live, setLive] = useState<Live>({});
  const [loading, setLoading] = useState(false);
  const [emittingAll, setEmittingAll] = useState(false);
  const [bulkBusy, setBulkBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [setupError, setSetupError] = useState("");
  const [viewer, setViewer] = useState<Viewer>(null);
  const [uploadFor, setUploadFor] = useState<CatalogItem | null>(null);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [showLegacy, setShowLegacy] = useState(false);
  const pdfCache = useRef(new Map<string, Uint8Array>());

  const refreshOverview = useCallback(async () => {
    try {
      const [list, all] = await Promise.all([listCompanies(), listDocuments()]);
      setCompanies(list);
      setAllDocs(all);
      setSetupError("");
    } catch (e) {
      if (e instanceof SetupRequiredError) setSetupError(e.message);
    }
  }, []);
  useEffect(() => { void refreshOverview(); }, [refreshOverview]);

  useEffect(() => () => { if (viewer) URL.revokeObjectURL(viewer.url); }, [viewer]);

  const reloadDocs = useCallback(async (digits: string) => {
    try { setDocs(await listDocuments(digits)); } catch (e) {
      if (e instanceof SetupRequiredError) setSetupError(e.message); else setError(errMsg(e, "Falha ao carregar documentos."));
    }
  }, []);

  const consult = async (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (!isValidCnpj(digits)) { setInputError("Informe um CNPJ válido."); return; }
    setInputError(""); setError(""); setNotice(""); setLoading(true); setLive({}); setHistory(null);
    setCnpj(digits); setCnpjInput(maskCnpj(digits));
    try {
      const data = await lookupCompany(digits);
      setCompany(data.company);
      setCatalog(data.catalog);
      if (data.warning) setNotice(data.warning + " Os emissores estaduais e municipais dependem desses dados.");
      if (data.company) await saveCompany(data.company).catch((e) => { if (e instanceof SetupRequiredError) setSetupError(e.message); });
      await reloadDocs(digits);
      void refreshOverview();
    } catch (e) {
      setError(errMsg(e, "Não foi possível consultar o CNPJ."));
      setCompany(null); setCatalog([]);
    } finally { setLoading(false); }
  };

  const docByTipo = useMemo(() => new Map(docs.map((d) => [d.tipo, d])), [docs]);

  const rowStatus = (item: CatalogItem): CertStatus => {
    const l = live[item.id];
    if (l?.status === "consultando") return "consultando";
    const doc = docByTipo.get(item.id);
    if (doc?.arquivo_id) return effectiveStatus(doc);
    if (l) return l.status;
    if (doc) return doc.situacao;
    if (item.modo === "automatico") return "aguardando";
    return item.implantado ? "intervencao" : "pendente";
  };

  /** Executa a emissão no servidor e grava cada resultado (PDF, hash, histórico) no Appwrite. */
  const runEmit = async (tipos?: string[]) => {
    if (!cnpj) return;
    const targets = (tipos ? catalog.filter((c) => tipos.includes(c.id)) : catalog);
    const automatic = targets.filter((c) => c.modo === "automatico" || c.id === "simples" || c.id === "sintegra");
    if (!automatic.length) return;
    setError("");
    setLive((cur) => ({ ...cur, ...Object.fromEntries(automatic.map((c) => [c.id, { tipo: c.id, status: "consultando" as CertStatus, detalhe: "Consultando o órgão emissor..." }])) }));
    try {
      const { results, requestId } = await emitCertificates(cnpj, automatic.map((c) => c.id));
      setLive((cur) => ({ ...cur, ...Object.fromEntries(results.map((r) => [r.tipo, { ...r, pdf: undefined }])) }));
      const owner = { cnpj, razaoSocial: company?.razaoSocial || "" };
      const savedFiles = new Map<string, { fileId: string; sha256: string }>();
      // Primeiro os que trazem PDF próprio; depois os que reutilizam o PDF de outro tipo.
      const ordered = [...results].sort((a, b) => Number(Boolean(b.pdf)) - Number(Boolean(a.pdf)));
      const failures: string[] = [];
      for (const r of ordered) {
        const item = catalog.find((c) => c.id === r.tipo);
        if (!item) continue;
        const worth = r.pdf || r.pdfDe || r.consulta || r.status === "indisponivel";
        if (!worth) continue;
        try {
          let pdf: Parameters<typeof persistResult>[0]["pdf"];
          if (r.pdf) pdf = { bytes: base64ToBytes(r.pdf), sha256: r.sha256 || "" };
          else if (r.pdfDe && savedFiles.has(r.pdfDe)) pdf = savedFiles.get(r.pdfDe);
          const status = !pdf && ["emitida", "negativa", "positiva", "positiva_efeito_negativa"].includes(r.status) ? "indisponivel" : r.status;
          const saved = await persistResult({
            company: owner, item, situacao: status, detalhe: r.detalhe, consulta: r.consulta, origem: "automatica", requestId,
            pdf, emissao: r.emissao, validade: r.validade, codigoAutenticidade: r.codigoAutenticidade,
          });
          if (r.pdf && saved?.arquivo_id) {
            savedFiles.set(r.tipo, { fileId: saved.arquivo_id, sha256: saved.sha256 });
            pdfCache.current.set(saved.arquivo_id, base64ToBytes(r.pdf));
          }
        } catch (e) {
          if (e instanceof SetupRequiredError) { setSetupError(e.message); break; }
          failures.push(`${item.nome}: ${errMsg(e, "falha ao salvar")}`);
        }
      }
      if (failures.length) setError("PDF recebido, mas não foi possível arquivar: " + failures.join(" · "));
      await reloadDocs(cnpj);
      void refreshOverview();
    } catch (e) {
      const message = errMsg(e, "Falha na emissão.");
      setError(message);
      setLive((cur) => ({ ...cur, ...Object.fromEntries(automatic.map((c) => [c.id, { tipo: c.id, status: "indisponivel" as CertStatus, detalhe: message }])) }));
    }
  };

  const emitAll = async () => { setEmittingAll(true); try { await runEmit(); } finally { setEmittingAll(false); } };

  const loadPdf = async (doc: StoredDocument) => {
    const cached = pdfCache.current.get(doc.arquivo_id);
    if (cached) return cached;
    const bytes = await getPdfBytes(doc.arquivo_id);
    pdfCache.current.set(doc.arquivo_id, bytes);
    return bytes;
  };

  const openViewer = async (doc: StoredDocument) => {
    try {
      const bytes = await loadPdf(doc);
      setViewer({ title: doc.nome, doc, name: fileName(doc.cnpj, doc.nome, doc.emissao), url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })) });
    } catch (e) { setError(errMsg(e, "Não foi possível abrir o PDF.")); }
  };

  const downloadDoc = async (doc: StoredDocument) => {
    try { downloadBlob(new Blob([await loadPdf(doc) as BlobPart], { type: "application/pdf" }), fileName(doc.cnpj, doc.nome, doc.emissao)); }
    catch (e) { setError(errMsg(e, "Falha no download.")); }
  };

  const docsWithPdf = useMemo(() => catalog.map((c) => docByTipo.get(c.id)).filter((d): d is StoredDocument => Boolean(d?.arquivo_id)), [catalog, docByTipo]);

  const collect = async (unique: boolean): Promise<PdfEntry[]> => {
    const seen = new Set<string>();
    const out: PdfEntry[] = [];
    for (const d of docsWithPdf) {
      if (unique && seen.has(d.arquivo_id)) continue;
      seen.add(d.arquivo_id);
      out.push({ name: fileName(d.cnpj, d.nome, d.emissao), bytes: await loadPdf(d) });
    }
    return out;
  };

  const zipAll = async () => {
    setBulkBusy("zip");
    try {
      const entries = await collect(false);
      const manifest = [
        `Central de Certidões — MW TECH CONTROL`, `CNPJ: ${maskCnpj(cnpj)}`, `Razão social: ${company?.razaoSocial || ""}`, `Gerado em: ${new Date().toLocaleString("pt-BR")}`, "",
        ...docsWithPdf.map((d) => `${d.nome} | ${d.orgao} | emissão ${dateBR(d.emissao)} | validade ${dateBR(d.validade)} | ${STATUS_LABEL[effectiveStatus(d)]} | SHA-256 ${d.sha256}`),
      ].join("\n");
      downloadBlob(await buildZip(entries, manifest), `certidoes_${cnpj}_${new Date().toISOString().slice(0, 10)}.zip`);
    } catch (e) { setError(errMsg(e, "Falha ao gerar o ZIP.")); } finally { setBulkBusy(""); }
  };

  const mergeAll = async () => {
    setBulkBusy("merge");
    try { downloadBlob(await mergePdfs(await collect(true)), `certidoes_unificadas_${cnpj}_${new Date().toISOString().slice(0, 10)}.pdf`); }
    catch (e) { setError(errMsg(e, "Falha ao unificar os PDFs.")); } finally { setBulkBusy(""); }
  };

  const openHistory = async () => {
    try { setHistory(await listHistory(cnpj)); } catch (e) { setError(errMsg(e, "Falha ao carregar o histórico.")); }
  };

  const summary = useMemo(() => {
    const counts = { regulares: 0, positivas: 0, vencidas: 0, vencendo: 0, intervencao: 0, indisponivel: 0 };
    for (const item of catalog) {
      const s = rowStatus(item);
      if (s === "negativa" || s === "positiva_efeito_negativa" || s === "emitida") counts.regulares++;
      if (s === "positiva") counts.positivas++;
      if (s === "vencida") counts.vencidas++;
      if (s === "intervencao") counts.intervencao++;
      if (s === "indisponivel") counts.indisponivel++;
      const days = daysToExpire(docByTipo.get(item.id)?.validade);
      if (days !== null && days >= 0 && days <= 30) counts.vencendo++;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, docs, live]);

  const alerts = useMemo(() => allDocs
    .filter((d) => d.arquivo_id && d.validade)
    .map((d) => ({ d, days: daysToExpire(d.validade) as number }))
    .filter((x) => x.days !== null && x.days <= 30)
    .sort((a, b) => a.days - b.days), [allDocs]);

  return (
    <div className="space-y-5 pb-10">
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-slate-500">Financeiro</p>
        <h1 className="text-3xl font-black tracking-tight text-[#07182d]">Central de Certidões</h1>
        <p className="max-w-3xl text-sm leading-6 text-slate-600">Informe o CNPJ: o sistema identifica a empresa, seleciona os emissores federais, estaduais e municipais e emite automaticamente o que os órgãos permitem. Documentos protegidos por CAPTCHA ou login gov.br ficam sinalizados para emissão manual e envio do PDF oficial.</p>
      </header>

      {setupError && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">{setupError}</p>}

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
            <input className="input mt-1 w-56 font-mono" inputMode="numeric" value={cnpjInput} disabled={loading}
              onChange={(e) => { setCnpjInput(maskCnpj(e.target.value)); setInputError(""); }} placeholder="00.000.000/0000-00" maxLength={18} required aria-invalid={Boolean(inputError)} />
          </label>
          <button type="submit" disabled={loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#102a43] px-5 text-sm font-black text-white hover:bg-[#173b5e] disabled:opacity-60">
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}Consultar
          </button>
          {companies.length > 0 && (
            <label className="text-sm font-bold text-slate-600">Empresas consultadas
              <select className="input mt-1 w-72" value="" onChange={(e) => e.target.value && void consult(e.target.value)}>
                <option value="">Selecionar…</option>
                {companies.map((c) => <option key={c.cnpj} value={c.cnpj}>{c.razaoSocial || maskCnpj(c.cnpj)} — {maskCnpj(c.cnpj)}</option>)}
              </select>
            </label>
          )}
        </form>
        {inputError && <p role="alert" className="mt-2 text-sm text-rose-700">{inputError}</p>}
        {notice && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-800">{notice}</p>}
        {error && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm font-semibold text-rose-700">{error}</p>}

        {cnpj && !loading && (
          <div className="mt-5 grid gap-3 border-t border-slate-100 pt-4 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-50 text-[#102a43]"><Building2 size={20} /></span>
              <div className="min-w-0">
                <p className="truncate font-black text-[#07182d]">{company?.razaoSocial || "Razão social indisponível"}</p>
                <p className="truncate text-xs text-slate-500">{company?.nomeFantasia ? `Nome fantasia: ${company.nomeFantasia}` : "Sem nome fantasia"} · {maskCnpj(cnpj)}</p>
              </div>
            </div>
            <div><span className="block text-xs font-bold text-slate-500">Município / UF</span>{company ? `${company.municipio || "—"} / ${company.uf || "—"}` : "—"}</div>
            <div><span className="block text-xs font-bold text-slate-500">Situação cadastral</span>{company?.situacaoCadastral || "—"}</div>
          </div>
        )}
      </section>

      {cnpj && !loading && catalog.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <div className="flex flex-wrap gap-2 text-[11px] font-black">
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">{summary.regulares} regular(es)</span>
              {summary.positivas > 0 && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">{summary.positivas} positiva(s)</span>}
              {summary.vencidas > 0 && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">{summary.vencidas} vencida(s)</span>}
              {summary.vencendo > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">{summary.vencendo} vencendo em 30 dias</span>}
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">{summary.intervencao} com intervenção</span>
              {summary.indisponivel > 0 && <span className="rounded-full bg-orange-50 px-2.5 py-1 text-orange-700">{summary.indisponivel} indisponível(is)</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void emitAll()} disabled={emittingAll} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#102a43] px-3 text-xs font-black text-white disabled:opacity-60">
                {emittingAll ? <Loader2 size={14} className="animate-spin" /> : <PlayCircle size={14} />}Emitir todas
              </button>
              <button type="button" onClick={() => void zipAll()} disabled={!docsWithPdf.length || Boolean(bulkBusy)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {bulkBusy === "zip" ? <Loader2 size={14} className="animate-spin" /> : <FolderArchive size={14} />}Baixar todas em ZIP
              </button>
              <button type="button" onClick={() => void mergeAll()} disabled={!docsWithPdf.length || Boolean(bulkBusy)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {bulkBusy === "merge" ? <Loader2 size={14} className="animate-spin" /> : <FileStack size={14} />}Unificar PDFs
              </button>
              <button type="button" onClick={() => void openHistory()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"><History size={14} />Histórico</button>
              <button type="button" onClick={() => void reloadDocs(cnpj)} title="Atualizar" className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><RefreshCw size={14} /></button>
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
                  const status = rowStatus(item);
                  const l = live[item.id];
                  const days = daysToExpire(doc?.validade);
                  const detail = l?.detalhe || doc?.consulta || (doc?.arquivo_id ? doc.detalhe : "") || item.motivoManual || "";
                  const busy = status === "consultando";
                  const canAuto = item.modo === "automatico";
                  return (
                    <tr key={item.id} className="align-top hover:bg-slate-50/60">
                      <td className="max-w-[340px] px-4 py-2.5">
                        <p className="font-bold text-[#07182d]">{item.nome}{item.opcional && <span className="ml-1 text-[10px] font-semibold text-slate-400">(quando aplicável)</span>}</p>
                        {detail && <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-slate-500" title={detail}>{detail}</p>}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">{item.orgao}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">{doc?.arquivo_id ? dateBR(doc.emissao) : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">
                        {doc?.arquivo_id ? (doc.validade ? <>{dateBR(doc.validade)}{days !== null && <span className={`block text-[10px] ${days < 0 ? "text-rose-600" : days <= 30 ? "text-amber-700" : "text-slate-400"}`}>{days < 0 ? `vencida há ${-days}d` : `${days} dia(s)`}</span>}</> : <span className="text-slate-400">Consulta pontual</span>) : "—"}
                      </td>
                      <td className="px-3 py-2.5"><StatusPill status={status} /></td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1.5">
                          {canAuto && <button type="button" disabled={busy || emittingAll} onClick={() => void runEmit([item.id])} title="Emitir" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-[#102a43] hover:bg-slate-50 disabled:opacity-50"><PlayCircle size={13} />Emitir</button>}
                          {!canAuto && item.urlManual && <a href={item.urlManual} target="_blank" rel="noopener noreferrer" title="Emitir no portal oficial" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-[#102a43] hover:bg-slate-50"><ExternalLink size={13} />Emitir</a>}
                          <button type="button" disabled={!doc?.arquivo_id} onClick={() => doc && void openViewer(doc)} title="Visualizar" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-30"><Eye size={14} /></button>
                          <button type="button" disabled={!doc?.arquivo_id} onClick={() => doc && void downloadDoc(doc)} title="Download" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-30"><Download size={14} /></button>
                          {!canAuto && <button type="button" onClick={() => setUploadFor(item)} title="Enviar PDF oficial" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-[#c99125] hover:bg-amber-50"><UploadCloud size={14} /></button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500">
            <ShieldCheck size={12} className="mr-1 inline" />Uma certidão só aparece como emitida quando o PDF oficial foi recebido do órgão ou enviado por você. Os arquivos ficam privados no Appwrite, separados por CNPJ, com hash SHA-256 e histórico.
            {company?.fonte && <> Dados cadastrais: {company.fonte}.</>}
          </p>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <button type="button" onClick={() => setShowLegacy((v) => !v)} className="text-sm font-black text-[#102a43] hover:underline">
          {showLegacy ? "Ocultar" : "Mostrar"} pasta de habilitação da MW TECH (cadastro manual)
        </button>
        {showLegacy && <div className="mt-4"><LegacyCertificateFolder /></div>}
      </section>

      {viewer && (
        <div className="fixed inset-0 z-[95] flex justify-end bg-slate-950/50" role="dialog" aria-modal="true" aria-label={viewer.title} onClick={() => setViewer(null)}>
          <div className="flex h-full w-full max-w-[1100px] flex-col bg-white shadow-2xl lg:w-[75vw]" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate font-black text-[#07182d]">{viewer.title}</p>
                <p className="truncate text-[11px] text-slate-500">{viewer.doc.orgao} · emissão {dateTimeBR(viewer.doc.emissao)} · {STATUS_LABEL[effectiveStatus(viewer.doc)]} · SHA-256 <span className="font-mono">{viewer.doc.sha256.slice(0, 16)}…</span>{viewer.doc.codigo_autenticidade && ` · código ${viewer.doc.codigo_autenticidade}`}</p>
              </div>
              <div className="flex gap-2">
                <a href={viewer.url} download={viewer.name} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-bold"><Download size={14} />Download</a>
                <button type="button" onClick={() => setViewer(null)} className="grid size-9 place-items-center rounded-lg border border-slate-200" aria-label="Fechar"><X size={16} /></button>
              </div>
            </div>
            <iframe title={viewer.title} src={viewer.url} className="min-h-0 w-full flex-1" />
          </div>
        </div>
      )}

      {uploadFor && cnpj && (
        <UploadModal item={uploadFor} company={{ cnpj, razaoSocial: company?.razaoSocial || "" }} onClose={() => setUploadFor(null)}
          onSaved={async () => { setUploadFor(null); await reloadDocs(cnpj); void refreshOverview(); }} />
      )}

      {history && (
        <div className="fixed inset-0 z-[95] flex justify-end bg-slate-950/50" role="dialog" aria-modal="true" aria-label="Histórico" onClick={() => setHistory(null)}>
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <p className="font-black text-[#07182d]">Histórico de emissões — {maskCnpj(cnpj)}</p>
              <button type="button" onClick={() => setHistory(null)} className="grid size-9 place-items-center rounded-lg border border-slate-200" aria-label="Fechar"><X size={16} /></button>
            </div>
            <ol className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto text-sm">
              {history.length === 0 && <li className="p-5 text-slate-500">Nenhuma emissão registrada.</li>}
              {history.map((h) => {
                const item = catalog.find((c) => c.id === h.tipo);
                return (
                  <li key={h.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#07182d]">{item?.nome || h.tipo}</strong><StatusPill status={h.situacao} />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">{dateTimeBR(h.created_at)} · {h.origem === "manual" ? "envio manual" : "consulta automática"}{h.sha256 && <> · SHA-256 <span className="font-mono">{h.sha256.slice(0, 12)}…</span></>}</p>
                    {h.detalhe && <p className="mt-1 text-xs text-slate-600">{h.detalhe}</p>}
                    {h.arquivo_id && item && <button type="button" className="mt-1 text-xs font-bold text-blue-700 hover:underline" onClick={() => void openViewer({ id: h.id, cnpj: h.cnpj, razao_social: company?.razaoSocial || "", tipo: h.tipo, nome: item.nome, orgao: item.orgao, emissao: h.created_at, validade: "", situacao: h.situacao, arquivo_id: h.arquivo_id, codigo_autenticidade: "", sha256: h.sha256, origem: "", detalhe: h.detalhe, consulta: "", updated_at: h.created_at })}>Ver PDF desta emissão</button>}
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

function UploadModal({ item, company, onClose, onSaved }: {
  item: CatalogItem; company: { cnpj: string; razaoSocial: string }; onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [situacao, setSituacao] = useState<CertStatus>("negativa");
  const [emissao, setEmissao] = useState(() => new Date().toISOString().slice(0, 10));
  const [validade, setValidade] = useState(() => item.validadeDias ? new Date(Date.now() + item.validadeDias * 86400000).toISOString().slice(0, 10) : "");
  const [codigo, setCodigo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) { setError("Selecione o PDF oficial."); return; }
    setBusy(true); setError("");
    try {
      await uploadManualPdf({ company, item, file, situacao, emissao, validade, codigoAutenticidade: codigo.trim() });
      await onSaved();
    } catch (err) { setError(errMsg(err, "Falha ao enviar o PDF.")); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[96] grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Enviar PDF oficial">
      <form onSubmit={submit} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div><h3 className="text-lg font-black text-[#07182d]">Enviar PDF oficial</h3><p className="text-xs text-slate-500">{item.nome} · {item.orgao}</p></div>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg hover:bg-slate-100" aria-label="Fechar"><X size={16} /></button>
        </div>
        {item.urlManual && <a href={item.urlManual} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline"><ExternalLink size={12} />Abrir portal oficial para emitir</a>}
        <label className="block text-sm font-bold text-slate-600">PDF
          <input type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" required />
        </label>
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
        {item.validadeDias && <p className="text-[11px] text-slate-500">Validade sugerida: {item.validadeDias} dias. Confira a data impressa na certidão.</p>}
        {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">Cancelar</button>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-[#102a43] px-5 py-2 text-sm font-black text-white disabled:opacity-60">{busy && <Loader2 size={14} className="animate-spin" />}Salvar</button>
        </div>
      </form>
    </div>
  );
}
