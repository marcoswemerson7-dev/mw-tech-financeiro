// Central de Certidões — armazenamento, histórico, notificações e renovação diária.
// Autenticação: JWT do Appwrite (mesmo login do MW TECH CONTROL), validado no Appwrite.
// Dados acessados apenas com a service role desta função; tabelas sem policies públicas.
import { createClient } from "npm:@supabase/supabase-js@2";

const APPWRITE_ENDPOINT = (Deno.env.get("APPWRITE_ENDPOINT") || "https://fra.cloud.appwrite.io/v1").replace(/\/$/, "");
const APPWRITE_PROJECT = Deno.env.get("APPWRITE_PROJECT_ID") || "6a9194e0002bdfa75d97";
const BUCKET = "certidoes";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const PDF_STATUSES = ["emitida", "negativa", "positiva", "positiva_efeito_negativa", "vencida"];
const STATUSES = new Set(["aguardando", "consultando", ...PDF_STATUSES, "intervencao", "indisponivel", "pendente"]);
const AUTOMATIC = new Set(["tcu", "ceis", "cnep"]);
const ALERT_DAYS = [30, 15, 7, 1];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-appwrite-jwt, authorization, apikey, x-client-info, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ scope: "certidoes", event, at: new Date().toISOString(), ...data }));
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const str = (v: unknown, max = 2000) => String(v ?? "").slice(0, max);
const isCnpj = (v: string) => /^\d{14}$/.test(v) && !/^(\d)\1+$/.test(v);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86400000);

async function sha256Hex(bytes: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function appwriteUser(req: Request) {
  const jwt = req.headers.get("x-appwrite-jwt") || "";
  if (!jwt) throw new HttpError(401, "Sessão necessária.");
  const r = await fetch(APPWRITE_ENDPOINT + "/account", { headers: { "X-Appwrite-Project": APPWRITE_PROJECT, "X-Appwrite-JWT": jwt }, signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (!r) throw new HttpError(503, "Não foi possível validar a sessão.");
  if (!r.ok) throw new HttpError(401, "Sessão inválida ou expirada.");
  const u = await r.json() as { $id?: string; email?: string };
  if (!u.$id) throw new HttpError(401, "Sessão inválida.");
  return { id: String(u.$id), email: String(u.email || "").toLowerCase() };
}

/** Próxima verificação: diária para integradas; 30 dias antes da validade; senão periodicidade. */
function schedule(tipo: string, validade: string | null, periodicidade: number, from = new Date()) {
  if (AUTOMATIC.has(tipo)) return addDays(from, 1).toISOString();
  if (validade) {
    const v = new Date(validade + "T12:00:00Z");
    const alert = addDays(v, -30);
    return (alert > from ? alert : addDays(from, 1)).toISOString();
  }
  return addDays(from, periodicidade).toISOString();
}

type Meta = {
  cnpj: string; razaoSocial?: string; tipo: string; nome: string; orgao?: string; modo?: string;
  situacao: string; detalhe?: string; consulta?: string; origem?: string; requestId?: string;
  emissao?: string; validade?: string; codigoAutenticidade?: string; sha256?: string; reuseFrom?: string; periodicidade?: number;
};

/** Grava uma consulta/emissão: PDF (opcional) no bucket, versão no histórico e situação atual. */
async function persist(owner: { id: string; email: string }, meta: Meta, pdf: Uint8Array | null) {
  const cnpj = digits(meta.cnpj);
  if (!isCnpj(cnpj)) throw new HttpError(400, "CNPJ inválido.");
  if (!/^[a-z0-9_]{2,40}$/.test(meta.tipo || "")) throw new HttpError(400, "Tipo inválido.");
  if (!STATUSES.has(meta.situacao)) throw new HttpError(400, "Situação inválida.");
  const now = new Date();
  let path: string | null = null;
  let hash: string | null = null;

  if (pdf) {
    if (pdf.length > 10 * 1024 * 1024) throw new HttpError(413, "O PDF deve ter no máximo 10 MB.");
    if (new TextDecoder().decode(pdf.subarray(0, 5)) !== "%PDF-") throw new HttpError(400, "O arquivo não é um PDF válido.");
    hash = await sha256Hex(pdf);
    if (meta.sha256 && meta.sha256 !== hash) throw new HttpError(400, "Hash SHA-256 do PDF não confere.");
    path = `${owner.id}/${cnpj}/${meta.tipo}/${now.toISOString().replace(/[:.]/g, "-")}_${hash.slice(0, 12)}.pdf`;
    const up = await db.storage.from(BUCKET).upload(path, pdf, { contentType: "application/pdf", upsert: false });
    if (up.error) throw new HttpError(500, "Falha ao arquivar o PDF: " + up.error.message);
  } else if (meta.reuseFrom) {
    // CEIS/CNEP reutilizam o PDF da consolidada TCU recém-arquivada.
    const { data: src } = await db.from("cert_documentos").select("arquivo_path, sha256").eq("owner_id", owner.id).eq("cnpj", cnpj).eq("tipo", meta.reuseFrom).maybeSingle();
    if (src?.arquivo_path) { path = src.arquivo_path; hash = src.sha256; }
  }
  const situacao = !path && PDF_STATUSES.includes(meta.situacao) ? "indisponivel" : meta.situacao;
  const validade = path && meta.validade ? meta.validade.slice(0, 10) : null;
  const stamp = meta.emissao ? Date.parse(meta.emissao) : NaN;
  const emissao = path && Number.isFinite(stamp) && stamp >= Date.UTC(2000, 0, 1) && stamp <= Date.now() + 86400000 ? new Date(stamp).toISOString() : null;

  await db.from("cert_versoes").insert({
    owner_id: owner.id, cnpj, tipo: meta.tipo, situacao, detalhe: str(meta.detalhe), arquivo_path: path, sha256: hash,
    emissao, validade, codigo_autenticidade: str(meta.codigoAutenticidade, 120), origem: str(meta.origem, 20), request_id: str(meta.requestId, 64),
  });

  const { data: current } = await db.from("cert_documentos").select("*").eq("owner_id", owner.id).eq("cnpj", cnpj).eq("tipo", meta.tipo).maybeSingle();
  const periodicidade = Math.min(365, Math.max(1, Number(meta.periodicidade || current?.periodicidade_dias || 30)));
  const base = {
    owner_id: owner.id, owner_email: owner.email, cnpj, razao_social: str(meta.razaoSocial, 255), tipo: meta.tipo, nome: str(meta.nome, 255),
    orgao: str(meta.orgao, 180), modo: meta.modo === "automatico" ? "automatico" : "manual", ultima_consulta: now.toISOString(),
    periodicidade_dias: periodicidade, updated_at: now.toISOString(),
  };
  let row;
  if (current?.arquivo_path && !path) {
    // Nunca substitui um PDF válido por uma falha de consulta: só registra a tentativa.
    const { data } = await db.from("cert_documentos").update({
      ...base, consulta: str(meta.consulta, 1000) || current.consulta,
      detalhe: situacao === "indisponivel" ? `Última tentativa falhou: ${str(meta.detalhe, 400)}` : current.detalhe,
      proxima_verificacao: schedule(meta.tipo, current.validade, periodicidade, now),
    }).eq("id", current.id).select().single();
    row = data;
  } else {
    const values = {
      ...base, situacao, emissao, validade, arquivo_path: path, sha256: hash, codigo_autenticidade: str(meta.codigoAutenticidade, 120),
      origem: str(meta.origem, 20), detalhe: str(meta.detalhe), consulta: str(meta.consulta, 1000),
      proxima_verificacao: schedule(meta.tipo, validade, periodicidade, now),
    };
    const { data, error } = await db.from("cert_documentos").upsert(values, { onConflict: "owner_id,cnpj,tipo" }).select().single();
    if (error) throw new HttpError(500, "Falha ao registrar a certidão: " + error.message);
    row = data;
  }
  if (path && current?.arquivo_path && current.arquivo_path !== path) {
    await notify(owner.id, cnpj, meta.tipo, `renovada:${meta.tipo}:${hash}`, "info", `${meta.nome} renovada`, `Nova versão arquivada para ${meta.razaoSocial || cnpj}. A versão anterior foi preservada no histórico.`);
  }
  if (situacao === "positiva") {
    await notify(owner.id, cnpj, meta.tipo, `positiva:${meta.tipo}:${hash || now.toISOString().slice(0, 10)}`, "critico", `${meta.nome}: situação positiva`, `Há registro para ${meta.razaoSocial || cnpj}. Verifique o PDF.`);
  }
  return row;
}

async function notify(owner: string, cnpj: string, tipo: string, chave: string, nivel: string, titulo: string, mensagem: string) {
  await db.from("cert_notificacoes").upsert({ owner_id: owner, cnpj, tipo, chave, nivel, titulo: titulo.slice(0, 200), mensagem: mensagem.slice(0, 500) }, { onConflict: "owner_id,chave", ignoreDuplicates: true });
}

// ---------- Conector TCU (mesma lógica de api/_lib/certidoes/connectors/tcu.ts) ----------
async function fetchRetry(url: string, attempts = 5) {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "MW-TECH-CONTROL/1.0" }, signal: AbortSignal.timeout(35000) });
      if (r.status >= 500 || r.status === 429) throw new Error("HTTP " + r.status);
      return r;
    } catch (e) { last = e; await new Promise((s) => setTimeout(s, 400 * 2 ** i)); }
  }
  throw last instanceof Error ? last : new Error("Falha de conexão");
}
const tcuSit = (s?: string) => (s === "NADA_CONSTA" ? "negativa" : s === "CONSTA" ? "positiva" : "indisponivel");

async function emitTcu(cnpj: string) {
  const r = await fetchRetry(`https://certidoes-apf.apps.tcu.gov.br/api/rest/publico/certidoes/${cnpj}?seEmitirPDF=true`);
  if (!r.ok) throw new Error(`TCU HTTP ${r.status}`);
  const d = await r.json();
  if (digits(d.cnpj).padStart(14, "0") !== cnpj) throw new Error("CNPJ da resposta não confere.");
  const raw = String(d.certidaoPDF || "").replace(/\s/g, "");
  const bin = atob(raw);
  const pdf = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  if (new TextDecoder().decode(pdf.subarray(0, 5)) !== "%PDF-") throw new Error("PDF inválido.");
  const items: { emissor?: string; tipo?: string; situacao?: string }[] = Array.isArray(d.certidoes) ? d.certidoes : [];
  const sts = items.map((i) => tcuSit(i.situacao));
  const overall = sts.includes("positiva") ? "positiva" : sts.length && sts.every((s) => s === "negativa") && ["INIDÔNEOS", "CNIA", "CEIS", "CNEP"].every((key) => items.some((i) => String(i.tipo || "").toUpperCase() === key)) ? "negativa" : "indisponivel";
  const resumo = items.map((i) => `${i.emissor || ""} ${i.tipo || ""}: ${String(i.situacao || "").replace(/_/g, " ").toLowerCase()}`.trim()).join(" · ");
  const find = (t: string) => items.find((i) => String(i.tipo || "").toUpperCase() === t);
  const rawTime = d.dataHoraGeracaoInMillis;
  const n = typeof rawTime === "number" || (typeof rawTime === "string" && /^\d+$/.test(rawTime)) ? Number(rawTime) : NaN;
  const ms = n < 100000000000 ? n * 1000 : n;
  const emissao = Number.isFinite(ms) && ms >= Date.UTC(2000, 0, 1) && ms <= Date.now() + 86400000 ? new Date(ms).toISOString() : undefined;
  return { pdf, overall, resumo, emissao, ceis: find("CEIS"), cnep: find("CNEP") };
}

/** Rotina diária: renova certidões integradas vencidas para verificação e gera alertas 30/15/7/1 dias. */
async function cron() {
  const nowIso = new Date().toISOString();
  const { data: due } = await db.from("cert_documentos").select("owner_id, owner_email, cnpj, razao_social").eq("tipo", "tcu").lte("proxima_verificacao", nowIso).limit(50);
  let renewed = 0, failed = 0;
  for (const doc of due || []) {
    const owner = { id: doc.owner_id, email: doc.owner_email };
    const base = { cnpj: doc.cnpj, razaoSocial: doc.razao_social, modo: "automatico", origem: "agendada", requestId: "cron-" + nowIso.slice(0, 10) };
    try {
      const t = await emitTcu(doc.cnpj);
      await persist(owner, { ...base, tipo: "tcu", nome: "Certidão Consolidada de Pessoa Jurídica", orgao: "TCU", situacao: t.overall, detalhe: t.resumo, emissao: t.emissao }, t.pdf);
      for (const [tipo, item, nome] of [["ceis", t.ceis, "Consulta CEIS — Empresas Inidôneas e Suspensas"], ["cnep", t.cnep, "Consulta CNEP — Empresas Punidas"]] as const) {
        await persist(owner, { ...base, tipo, nome, orgao: "CGU / Portal da Transparência", situacao: item ? tcuSit(item.situacao) : "indisponivel",
          detalhe: item ? `Resultado na Consulta Consolidada TCU: ${String(item.situacao).replace(/_/g, " ").toLowerCase()}.` : "Não retornado pelo TCU.", reuseFrom: "tcu", emissao: t.emissao }, null);
      }
      renewed++;
    } catch (e) {
      failed++;
      await persist(owner, { ...base, tipo: "tcu", nome: "Certidão Consolidada de Pessoa Jurídica", orgao: "TCU", situacao: "indisponivel", detalhe: `Serviço indisponível na verificação diária: ${e instanceof Error ? e.message : e}` }, null).catch(() => undefined);
    }
  }

  // Alertas de vencimento e intervenção necessária.
  const { data: withValidity } = await db.from("cert_documentos").select("id, owner_id, cnpj, razao_social, tipo, nome, validade").not("arquivo_path", "is", null).not("validade", "is", null).lte("validade", addDays(new Date(), 31).toISOString().slice(0, 10));
  let alerts = 0;
  for (const d of withValidity || []) {
    const days = Math.ceil((new Date(d.validade + "T23:59:59Z").getTime() - Date.now()) / 86400000);
    const empresa = d.razao_social || d.cnpj;
    if (days < 0) {
      await db.from("cert_documentos").update({ situacao: "vencida", updated_at: nowIso }).eq("id", d.id);
      await notify(d.owner_id, d.cnpj, d.tipo, `vencida:${d.id}:${d.validade}`, "critico", `${d.nome} vencida`, `${empresa}: venceu em ${d.validade.split("-").reverse().join("/")}. Renove a certidão.`);
      alerts++;
      continue;
    }
    const threshold = ALERT_DAYS.filter((t) => days <= t).sort((a, b) => a - b)[0];
    if (threshold !== undefined) {
      await notify(d.owner_id, d.cnpj, d.tipo, `vence:${d.id}:${d.validade}:${threshold}`, threshold <= 7 ? "critico" : "atencao", `${d.nome} vence em ${days} dia(s)`, `${empresa}: validade ${d.validade.split("-").reverse().join("/")}.`);
      alerts++;
    }
  }
  log("cron", { due: due?.length || 0, renewed, failed, alerts });
  return { renewed, failed, alerts };
}

// Registra a URL desta função para o agendamento diário (pg_cron), sem URL fixa na migração.
let urlRegistered = false;
async function registerFunctionUrl() {
  if (urlRegistered) return;
  urlRegistered = true;
  const url = Deno.env.get("SUPABASE_URL")!.replace(/\/$/, "") + "/functions/v1/mw-certidoes";
  await db.from("cert_config").update({ function_url: url }).eq("id", 1).is("function_url", null);
}

Deno.serve(async (req) => {
  registerFunctionUrl().catch(() => { urlRegistered = false; });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const contentType = req.headers.get("content-type") || "";
    let body: Record<string, unknown> = {};
    let file: Uint8Array | null = null;
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      body = JSON.parse(String(form.get("meta") || "{}"));
      body.action = form.get("action") || body.action;
      const f = form.get("file");
      if (f instanceof File) file = new Uint8Array(await f.arrayBuffer());
    } else {
      body = await req.json().catch(() => ({}));
    }

    if (body.action === "cron") {
      const token = req.headers.get("x-cron-token") || "";
      const { data } = await db.from("cert_config").select("cron_token").eq("id", 1).single();
      if (!token || !data?.cron_token || token !== data.cron_token) return json({ error: "Não autorizado." }, 401);
      return json(await cron());
    }

    const user = await appwriteUser(req);
    switch (body.action) {
      case "overview": {
        const [companies, documents, notifications] = await Promise.all([
          db.from("cert_empresas").select("cnpj, razao_social, nome_fantasia, municipio, uf, updated_at").eq("owner_id", user.id).order("updated_at", { ascending: false }).limit(200),
          db.from("cert_documentos").select("*").eq("owner_id", user.id).order("updated_at", { ascending: false }).limit(1000),
          db.from("cert_notificacoes").select("*").eq("owner_id", user.id).eq("lida", false).order("created_at", { ascending: false }).limit(30),
        ]);
        return json({ companies: companies.data || [], documents: documents.data || [], notifications: notifications.data || [] });
      }
      case "company": {
        const cnpj = digits(body.cnpj);
        if (!isCnpj(cnpj)) throw new HttpError(400, "CNPJ inválido.");
        const [documents, versions] = await Promise.all([
          db.from("cert_documentos").select("*").eq("owner_id", user.id).eq("cnpj", cnpj),
          db.from("cert_versoes").select("*").eq("owner_id", user.id).eq("cnpj", cnpj).order("created_at", { ascending: false }).limit(300),
        ]);
        return json({ documents: documents.data || [], versions: versions.data || [] });
      }
      case "save_company": {
        const c = (body.company || {}) as Record<string, unknown>;
        const cnpj = digits(c.cnpj);
        if (!isCnpj(cnpj)) throw new HttpError(400, "CNPJ inválido.");
        await db.from("cert_empresas").upsert({
          owner_id: user.id, cnpj, razao_social: str(c.razaoSocial, 255), nome_fantasia: str(c.nomeFantasia, 255), municipio: str(c.municipio, 120),
          uf: str(c.uf, 2), codigo_ibge: str(c.codigoIbge, 10), dados: c, updated_at: new Date().toISOString(),
        }, { onConflict: "owner_id,cnpj" });
        return json({ ok: true });
      }
      case "persist": {
        const document = await persist(user, body as unknown as Meta, file);
        log("persist", { user: user.id, cnpj: digits(body.cnpj), tipo: body.tipo, situacao: document?.situacao, sha256: document?.sha256 });
        return json({ document });
      }
      case "pdf_url": {
        const path = String(body.path || "");
        if (!path.startsWith(user.id + "/") || path.includes("..")) throw new HttpError(403, "Documento não pertence a este usuário.");
        const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, 120);
        if (error || !data) throw new HttpError(404, "PDF não encontrado.");
        return json({ url: data.signedUrl });
      }
      case "notifications_read": {
        const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 100) : [];
        if (ids.length) await db.from("cert_notificacoes").update({ lida: true }).eq("owner_id", user.id).in("id", ids);
        return json({ ok: true });
      }
      default:
        throw new HttpError(400, "Ação inválida.");
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    log("error", { error: e instanceof Error ? e.message : String(e) });
    return json({ error: "Falha inesperada na Central de Certidões." }, 500);
  }
});
