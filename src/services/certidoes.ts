import { ID, Permission, Query, Role } from "appwrite";
import { account, appwriteClient, appwriteConfig, storage, tables } from "../lib/appwrite";

/*
 * Central de Certidões — armazenamento permanente por CNPJ no Appwrite.
 * Tabelas com segurança por linha (rowSecurity) e bucket com segurança por arquivo:
 * cada registro/PDF recebe permissão somente para o usuário que o emitiu.
 * Estrutura criada por `npm run appwrite:setup` (scripts/setup-appwrite.ts).
 */

export const CERT_TABLES = {
  empresas: "certidoes_empresas",
  documentos: "certidoes_documentos",
  historico: "certidoes_historico",
} as const;
export const CERT_BUCKET = import.meta.env.VITE_APPWRITE_CERTIDOES_BUCKET_ID || "certidoes";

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
  emissao: string; validade: string; situacao: CertStatus; arquivo_id: string; codigo_autenticidade: string;
  sha256: string; origem: "automatica" | "manual" | ""; detalhe: string; consulta: string; updated_at: string;
};

export type HistoryEntry = {
  id: string; cnpj: string; tipo: string; situacao: CertStatus; detalhe: string; arquivo_id: string;
  sha256: string; origem: string; request_id: string; created_at: string;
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

// ---------- Appwrite ----------

const isMissing = (e: unknown) => {
  const err = e as { code?: number; type?: string; message?: string };
  return err?.code === 404 && /table|collection|bucket|database/i.test(String(err.type || err.message || ""));
};
async function guard<T>(run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) {
    if (isMissing(e)) throw new SetupRequiredError("Armazenamento de certidões ainda não criado no Appwrite. Execute `npm run appwrite:setup` com a chave de API do projeto.");
    throw e;
  }
}

async function ownerPermissions() {
  const user = await account.get();
  const me = Role.user(user.$id);
  return { userId: user.$id, perms: [Permission.read(me), Permission.update(me), Permission.delete(me)] };
}

const db = appwriteConfig.databaseId;
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function toDoc(row: any): StoredDocument {
  return {
    id: row.$id, cnpj: str(row.cnpj), razao_social: str(row.razao_social), tipo: str(row.tipo), nome: str(row.nome), orgao: str(row.orgao),
    emissao: str(row.emissao), validade: str(row.validade), situacao: (str(row.situacao) || "aguardando") as CertStatus,
    arquivo_id: str(row.arquivo_id), codigo_autenticidade: str(row.codigo_autenticidade), sha256: str(row.sha256),
    origem: str(row.origem) as StoredDocument["origem"], detalhe: str(row.detalhe), consulta: str(row.consulta), updated_at: str(row.updated_at || row.$updatedAt),
  };
}

export async function listDocuments(cnpj?: string): Promise<StoredDocument[]> {
  return guard(async () => {
    const queries = [Query.orderDesc("updated_at"), Query.limit(500)];
    if (cnpj) queries.unshift(Query.equal("cnpj", onlyDigits(cnpj)));
    const result = await tables.listRows({ databaseId: db, tableId: CERT_TABLES.documentos, queries });
    return result.rows.map(toDoc);
  });
}

export async function listHistory(cnpj: string): Promise<HistoryEntry[]> {
  return guard(async () => {
    const result = await tables.listRows({ databaseId: db, tableId: CERT_TABLES.historico, queries: [Query.equal("cnpj", onlyDigits(cnpj)), Query.orderDesc("created_at"), Query.limit(200)] });
    return result.rows.map((r: any) => ({ id: r.$id, cnpj: str(r.cnpj), tipo: str(r.tipo), situacao: str(r.situacao) as CertStatus, detalhe: str(r.detalhe), arquivo_id: str(r.arquivo_id), sha256: str(r.sha256), origem: str(r.origem), request_id: str(r.request_id), created_at: str(r.created_at) }));
  });
}

export async function listCompanies(): Promise<Pick<Company, "cnpj" | "razaoSocial" | "nomeFantasia" | "municipio" | "uf">[]> {
  return guard(async () => {
    const result = await tables.listRows({ databaseId: db, tableId: CERT_TABLES.empresas, queries: [Query.orderDesc("updated_at"), Query.limit(100)] });
    return result.rows.map((r: any) => ({ cnpj: str(r.cnpj), razaoSocial: str(r.razao_social), nomeFantasia: str(r.nome_fantasia), municipio: str(r.municipio), uf: str(r.uf) }));
  });
}

export async function saveCompany(company: Company) {
  return guard(async () => {
    const { perms } = await ownerPermissions();
    const existing = await tables.listRows({ databaseId: db, tableId: CERT_TABLES.empresas, queries: [Query.equal("cnpj", company.cnpj), Query.limit(1)] });
    const data = {
      cnpj: company.cnpj, razao_social: company.razaoSocial.slice(0, 255), nome_fantasia: company.nomeFantasia.slice(0, 255),
      municipio: company.municipio.slice(0, 120), uf: company.uf.slice(0, 2), codigo_ibge: company.codigoIbge.slice(0, 10),
      dados: JSON.stringify(company).slice(0, 16000), updated_at: new Date().toISOString(),
    };
    if (existing.rows[0]) await tables.updateRow({ databaseId: db, tableId: CERT_TABLES.empresas, rowId: existing.rows[0].$id, data });
    else await tables.createRow({ databaseId: db, tableId: CERT_TABLES.empresas, rowId: ID.unique(), data, permissions: perms });
  });
}

export async function sha256Hex(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function base64ToBytes(base64: string) {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function uploadPdf(bytes: Uint8Array, filename: string, perms: string[]) {
  if (bytes.length > 10 * 1024 * 1024) throw new Error("O PDF deve ter no máximo 10 MB.");
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") throw new Error("O arquivo não é um PDF válido.");
  const file = new File([bytes as BlobPart], filename, { type: "application/pdf" });
  const uploaded = await storage.createFile({ bucketId: CERT_BUCKET, fileId: ID.unique(), file, permissions: perms });
  return uploaded.$id;
}

/** Baixa o PDF privado usando a sessão do usuário (sem URL pública). */
export async function getPdfBytes(fileId: string): Promise<Uint8Array> {
  const url = new URL(`${appwriteConfig.endpoint}/storage/buckets/${CERT_BUCKET}/files/${fileId}/view`);
  const buffer = await appwriteClient.call("get", url, { "X-Appwrite-Project": appwriteConfig.projectId }, {}, "arrayBuffer") as ArrayBuffer;
  return new Uint8Array(buffer);
}

type Persist = {
  company: Pick<Company, "cnpj" | "razaoSocial">;
  item: Pick<CatalogItem, "id" | "nome" | "orgao">;
  situacao: CertStatus;
  detalhe: string;
  consulta?: string;
  origem: "automatica" | "manual";
  requestId?: string;
  pdf?: { bytes: Uint8Array; sha256: string } | { fileId: string; sha256: string };
  emissao?: string;
  validade?: string;
  codigoAutenticidade?: string;
};

/**
 * Grava o resultado de uma emissão:
 *  - com PDF: envia o arquivo (privado), atualiza o documento atual e registra no histórico;
 *  - sem PDF: registra no histórico e só atualiza o documento se ainda não houver PDF guardado
 *    (um PDF válido anterior nunca é substituído por uma falha de consulta).
 * PDFs anteriores são preservados e continuam referenciados no histórico.
 */
export async function persistResult(p: Persist): Promise<StoredDocument | null> {
  return guard(async () => {
    const { userId, perms } = await ownerPermissions();
    const cnpj = onlyDigits(p.company.cnpj);
    const now = new Date().toISOString();
    let fileId = "";
    let hash = "";
    if (p.pdf && "bytes" in p.pdf) {
      hash = await sha256Hex(p.pdf.bytes);
      if (p.pdf.sha256 && p.pdf.sha256 !== hash) throw new Error("Hash SHA-256 do PDF não confere com o recebido do servidor.");
      fileId = await uploadPdf(p.pdf.bytes, `${p.item.id}-${cnpj}-${now.slice(0, 10)}.pdf`, perms);
    } else if (p.pdf && "fileId" in p.pdf) {
      fileId = p.pdf.fileId;
      hash = p.pdf.sha256;
    }
    if (!fileId && PDF_STATUSES.includes(p.situacao)) throw new Error("Situação de certidão emitida exige PDF oficial.");

    await tables.createRow({
      databaseId: db, tableId: CERT_TABLES.historico, rowId: ID.unique(), permissions: perms,
      data: { cnpj, tipo: p.item.id, situacao: p.situacao, detalhe: p.detalhe.slice(0, 2000), arquivo_id: fileId, sha256: hash,
        origem: p.origem, request_id: (p.requestId || "").slice(0, 64), user_id: userId, created_at: now },
    });

    const existing = await tables.listRows({ databaseId: db, tableId: CERT_TABLES.documentos, queries: [Query.equal("cnpj", cnpj), Query.equal("tipo", p.item.id), Query.limit(1)] });
    const current = existing.rows[0] ? toDoc(existing.rows[0]) : null;
    if (current?.arquivo_id && !fileId) {
      // Mantém o PDF anterior; só atualiza a consulta textual, se houver.
      if (p.consulta) await tables.updateRow({ databaseId: db, tableId: CERT_TABLES.documentos, rowId: current.id, data: { consulta: p.consulta.slice(0, 1000) } });
      return current;
    }
    const data = {
      cnpj, razao_social: p.company.razaoSocial.slice(0, 255), tipo: p.item.id, nome: p.item.nome.slice(0, 255), orgao: p.item.orgao.slice(0, 180),
      emissao: fileId ? (p.emissao || now) : null, validade: fileId && p.validade ? p.validade : null, situacao: p.situacao,
      arquivo_id: fileId, codigo_autenticidade: (p.codigoAutenticidade || "").slice(0, 120), sha256: hash,
      origem: p.origem, detalhe: p.detalhe.slice(0, 2000), consulta: (p.consulta || "").slice(0, 1000), updated_at: now,
    };
    const row = current
      ? await tables.updateRow({ databaseId: db, tableId: CERT_TABLES.documentos, rowId: current.id, data })
      : await tables.createRow({ databaseId: db, tableId: CERT_TABLES.documentos, rowId: ID.unique(), data: { ...data, created_at: now }, permissions: perms });
    return toDoc(row);
  });
}

/** Envio manual do PDF oficial emitido no portal do órgão (casos com CAPTCHA/login). */
export async function uploadManualPdf(args: {
  company: Pick<Company, "cnpj" | "razaoSocial">; item: Pick<CatalogItem, "id" | "nome" | "orgao">; file: File;
  situacao: CertStatus; emissao: string; validade: string; codigoAutenticidade: string;
}) {
  if (args.file.type !== "application/pdf" && !args.file.name.toLowerCase().endsWith(".pdf")) throw new Error("Envie a certidão em PDF.");
  const bytes = new Uint8Array(await args.file.arrayBuffer());
  return persistResult({
    company: args.company, item: args.item, situacao: args.situacao, origem: "manual",
    detalhe: "PDF oficial enviado manualmente após emissão no portal do órgão.",
    pdf: { bytes, sha256: "" }, emissao: args.emissao ? new Date(args.emissao + "T12:00:00").toISOString() : undefined,
    validade: args.validade ? new Date(args.validade + "T12:00:00").toISOString() : undefined, codigoAutenticidade: args.codigoAutenticidade,
  });
}
