import { account } from "../lib/appwrite";

/*
 * Central de Certidões — armazenamento permanente por CNPJ no Supabase do MW TECH CONTROL.
 * Tudo passa pela Edge Function `mw-certidoes`, que valida o JWT do Appwrite (login atual)
 * e acessa tabelas/bucket privados com a service role; nenhuma chave chega ao navegador.
 * Estrutura: supabase/migrations/20261213220000_central_certidoes.sql.
 */

const EDGE = String(import.meta.env.VITE_MW_SUPABASE_URL || "").replace(/\/$/, "") + "/functions/v1/mw-certidoes";

export type CertStatus =
  | "aguardando" | "consultando" | "emitida" | "negativa" | "positiva"
  | "positiva_efeito_negativa" | "vencida" | "intervencao" | "indisponivel" | "pendente";

export const STATUS_LABEL: Record<CertStatus, string> = {
  aguardando: "Aguardando emissão",
  consultando: "Consultando",
  emitida: "Emitida",
  negativa: "Negativa",
  positiva: "Positiva",
  positiva_efeito_negativa: "Positiva com efeitos de negativa",
  vencida: "Vencida",
  intervencao: "Intervenção necessária",
  indisponivel: "Serviço indisponível",
  pendente: "Integração pendente",
};

/** Situações que só existem com um PDF oficial. */
export const PDF_STATUSES: CertStatus[] = ["emitida", "negativa", "positiva", "positiva_efeito_negativa", "vencida"];

export type Company = {
  cnpj: string; razaoSocial: string; nomeFantasia: string; municipio: string; uf: string; codigoIbge: string;
  situacaoCadastral: string; dataSituacaoCadastral: string; naturezaJuridica: string; porte: string;
  simples: { optante: boolean | null; dataOpcao: string; dataExclusao: string; mei: boolean | null } | null;
  inscricoesEstaduais: { inscricao: string; uf: string; ativa: boolean }[];
  fonte: string; consultadoEm: string;
};

export type CatalogItem = {
  id: string; nome: string; orgao: string; categoria: string; escopo: "federal" | "estadual" | "municipal";
  modo: "automatico" | "manual"; urlManual?: string; motivoManual?: string; validadeDias?: number; opcional?: boolean; implantado: boolean;
};

export type EmitResult = {
  tipo: string; status: CertStatus; detalhe: string; pdf?: string; pdfDe?: string; sha256?: string;
  emissao?: string; validade?: string; codigoAutenticidade?: string; consulta?: string; urlManual?: string;
  tentativas?: number; duracaoMs?: number;
};

export type StoredDocument = {
  id: string; cnpj: string; razao_social: string; tipo: string; nome: string; orgao: string;
  emissao: string; validade: string; situacao: CertStatus;
  /** Caminho do PDF no bucket privado (vazio quando não há PDF oficial). */
  arquivo_id: string; codigo_autenticidade: string;
  sha256: string; origem: string; detalhe: string; consulta: string; updated_at: string;
  ultima_consulta: string; proxima_verificacao: string; periodicidade_dias: number;
};

export type CertNotification = { id: string; cnpj: string; tipo: string; nivel: "info" | "atencao" | "critico"; titulo: string; mensagem: string; created_at: string };

export type HistoryEntry = {
  id: string; cnpj: string; tipo: string; situacao: CertStatus; detalhe: string; arquivo_id: string;
  sha256: string; origem: string; request_id: string; created_at: string; emissao: string; validade: string; codigo_autenticidade: string;
};

export class SetupRequiredError extends Error {}

const onlyDigits = (v: string) => v.replace(/\D/g, "");

export function isValidCnpj(value: string) {
  const d = onlyDigits(value);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dig = (base: string, w: number[]) => { const n = w.reduce((s, x, i) => s + x * Number(base[i]), 0) % 11; return n < 2 ? 0 : 11 - n; };
  return dig(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && dig(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}

export function maskCnpj(value: string) {
  const d = onlyDigits(value).slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
}

/** Situação efetiva considerando a validade (vencida prevalece sobre a situação emitida). */
export function effectiveStatus(doc: Pick<StoredDocument, "situacao" | "validade" | "arquivo_id">): CertStatus {
  if (doc.arquivo_id && doc.validade) {
    const end = new Date(doc.validade.slice(0, 10) + "T23:59:59");
    if (!Number.isNaN(end.getTime()) && end.getTime() < Date.now()) return "vencida";
  }
  return doc.situacao;
}

export function daysToExpire(validade?: string) {
  if (!validade) return null;
  const end = new Date(validade.slice(0, 10) + "T23:59:59");
  return Number.isNaN(end.getTime()) ? null : Math.ceil((end.getTime() - Date.now()) / 86400000);
}

// ---------- API (Vercel) ----------

async function api<T>(body: Record<string, unknown>): Promise<T> {
  const { jwt } = await account.createJWT();
  const response = await fetch("/api/certificates", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + jwt },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Falha na Central de Certidões (HTTP ${response.status}).`);
  return data as T;
}

export const lookupCompany = (cnpj: string) =>
  api<{ company: Company | null; catalog: CatalogItem[]; warning?: string; requestId: string }>({ action: "company", cnpj: onlyDigits(cnpj) });

export const emitCertificates = (cnpj: string, tipos?: string[]) =>
  api<{ results: EmitResult[]; company: Company | null; requestId: string }>({ action: "emit", cnpj: onlyDigits(cnpj), tipos });

// ---------- Armazenamento (Supabase via Edge Function) ----------

async function edge<T>(action: string, payload: Record<string, unknown> = {}, file?: Blob): Promise<T> {
  if (!import.meta.env.VITE_MW_SUPABASE_URL) throw new SetupRequiredError("Supabase do MW TECH CONTROL não configurado neste ambiente.");
  const { jwt } = await account.createJWT();
  let init: RequestInit;
  if (file) {
    const form = new FormData();
    form.append("action", action);
    form.append("meta", JSON.stringify(payload));
    form.append("file", file, "certidao.pdf");
    init = { method: "POST", headers: { "X-Appwrite-JWT": jwt }, body: form };
  } else {
    init = { method: "POST", headers: { "Content-Type": "application/json", "X-Appwrite-JWT": jwt }, body: JSON.stringify({ action, ...payload }) };
  }
  const response = await fetch(EDGE, init).catch(() => null);
  if (!response) throw new SetupRequiredError("Arquivo de certidões indisponível no momento (falha de conexão com o Supabase).");
  const data = await response.json().catch(() => ({}));
  if (response.status === 404 && !data.error) throw new SetupRequiredError("Arquivo de certidões ainda não implantado no Supabase (função mw-certidoes).");
  if (!response.ok) throw new Error(data.error || `Falha no arquivo de certidões (HTTP ${response.status}).`);
  return data as T;
}

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function toDoc(r: any): StoredDocument {
  return {
    id: s(r.id), cnpj: s(r.cnpj), razao_social: s(r.razao_social), tipo: s(r.tipo), nome: s(r.nome), orgao: s(r.orgao),
    emissao: s(r.emissao), validade: s(r.validade), situacao: (s(r.situacao) || "aguardando") as CertStatus,
    arquivo_id: s(r.arquivo_path), codigo_autenticidade: s(r.codigo_autenticidade), sha256: s(r.sha256), origem: s(r.origem),
    detalhe: s(r.detalhe), consulta: s(r.consulta), updated_at: s(r.updated_at), ultima_consulta: s(r.ultima_consulta),
    proxima_verificacao: s(r.proxima_verificacao), periodicidade_dias: Number(r.periodicidade_dias || 30),
  };
}

function toHistory(r: any): HistoryEntry {
  return {
    id: s(r.id), cnpj: s(r.cnpj), tipo: s(r.tipo), situacao: s(r.situacao) as CertStatus, detalhe: s(r.detalhe), arquivo_id: s(r.arquivo_path),
    sha256: s(r.sha256), origem: s(r.origem), request_id: s(r.request_id), created_at: s(r.created_at), emissao: s(r.emissao),
    validade: s(r.validade), codigo_autenticidade: s(r.codigo_autenticidade),
  };
}

export type Overview = {
  companies: { cnpj: string; razaoSocial: string; nomeFantasia: string; municipio: string; uf: string }[];
  documents: StoredDocument[];
  notifications: CertNotification[];
};

export async function getOverview(): Promise<Overview> {
  const data = await edge<{ companies: any[]; documents: any[]; notifications: CertNotification[] }>("overview");
  return {
    companies: data.companies.map((c) => ({ cnpj: s(c.cnpj), razaoSocial: s(c.razao_social), nomeFantasia: s(c.nome_fantasia), municipio: s(c.municipio), uf: s(c.uf) })),
    documents: data.documents.map(toDoc),
    notifications: data.notifications || [],
  };
}

export async function getCompanyArchive(cnpj: string) {
  const data = await edge<{ documents: any[]; versions: any[] }>("company", { cnpj: onlyDigits(cnpj) });
  return { documents: data.documents.map(toDoc), history: data.versions.map(toHistory) };
}

export const saveCompany = (company: Company) => edge("save_company", { company });

export const markNotificationsRead = (ids: string[]) => edge("notifications_read", { ids });

export async function sha256Hex(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function base64ToBytes(base64: string) {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** Baixa o PDF privado por URL assinada de curta duração (2 min). */
export async function getPdfBytes(path: string): Promise<Uint8Array> {
  const { url } = await edge<{ url: string }>("pdf_url", { path });
  const response = await fetch(url);
  if (!response.ok) throw new Error("Não foi possível baixar o PDF.");
  return new Uint8Array(await response.arrayBuffer());
}

export type PersistInput = {
  company: Pick<Company, "cnpj" | "razaoSocial">;
  item: Pick<CatalogItem, "id" | "nome" | "orgao" | "modo">;
  situacao: CertStatus;
  detalhe: string;
  consulta?: string;
  origem: "automatica" | "manual" | "assistida";
  requestId?: string;
  pdf?: Uint8Array;
  sha256?: string;
  reuseFrom?: string;
  emissao?: string;
  validade?: string;
  codigoAutenticidade?: string;
  periodicidade?: number;
};

/**
 * Grava o resultado de uma emissão (PDF privado + histórico + situação atual).
 * O servidor nunca substitui um PDF válido por uma falha e preserva todas as versões anteriores.
 */
export async function persistResult(p: PersistInput): Promise<StoredDocument | null> {
  if (!p.pdf && !p.reuseFrom && PDF_STATUSES.includes(p.situacao)) throw new Error("Situação de certidão emitida exige PDF oficial.");
  const meta = {
    cnpj: onlyDigits(p.company.cnpj), razaoSocial: p.company.razaoSocial, tipo: p.item.id, nome: p.item.nome, orgao: p.item.orgao, modo: p.item.modo,
    situacao: p.situacao, detalhe: p.detalhe, consulta: p.consulta, origem: p.origem, requestId: p.requestId, reuseFrom: p.reuseFrom,
    emissao: p.emissao, validade: p.validade, codigoAutenticidade: p.codigoAutenticidade, periodicidade: p.periodicidade,
    sha256: p.pdf ? await sha256Hex(p.pdf) : undefined,
  };
  if (p.pdf && p.sha256 && meta.sha256 !== p.sha256) throw new Error("Hash SHA-256 do PDF não confere com o recebido do órgão.");
  const data = await edge<{ document: any }>("persist", meta, p.pdf ? new Blob([p.pdf as BlobPart], { type: "application/pdf" }) : undefined);
  return data.document ? toDoc(data.document) : null;
}

/** Envio do PDF oficial emitido no portal do órgão (CAPTCHA/login). */
export async function uploadManualPdf(args: {
  company: Pick<Company, "cnpj" | "razaoSocial">; item: Pick<CatalogItem, "id" | "nome" | "orgao" | "modo">; file: Blob;
  situacao: CertStatus; emissao: string; validade: string; codigoAutenticidade: string; origem?: "manual" | "assistida"; detalhe?: string;
}) {
  const bytes = new Uint8Array(await args.file.arrayBuffer());
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") throw new Error("Envie a certidão em PDF.");
  return persistResult({
    company: args.company, item: args.item, situacao: args.situacao, origem: args.origem || "manual",
    detalhe: args.detalhe || (args.origem === "assistida" ? "PDF oficial capturado pelo assistente de emissão." : "PDF oficial enviado após emissão no portal do órgão."),
    pdf: bytes, emissao: args.emissao ? new Date(args.emissao + "T12:00:00").toISOString() : undefined,
    validade: args.validade || undefined, codigoAutenticidade: args.codigoAutenticidade,
  });
}
