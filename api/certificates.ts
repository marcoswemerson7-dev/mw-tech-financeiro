// Central de Certidões — endpoint único (consulta cadastral, catálogo e emissão).
// POST /api/certificates  { action: "company" | "emit", cnpj: string, tipos?: string[] }
import { randomUUID } from "node:crypto";
import { AuthError, requireUser } from "./_lib/certidoes/auth.js";
import { resolveCatalog } from "./_lib/certidoes/catalog.js";
import { isValidCnpj, lookupCompany, onlyDigits } from "./_lib/certidoes/cnpj.js";
import { audit } from "./_lib/certidoes/http.js";
import { emit } from "./_lib/certidoes/registry.js";
import type { Company } from "./_lib/certidoes/types.js";

export const maxDuration = 60;

type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = { setHeader: (k: string, v: string) => void; status: (n: number) => Res; json: (x: unknown) => void };

// Limite simples por instância para evitar disparos repetidos aos órgãos.
const recent = new Map<string, number[]>();
function rateLimited(key: string, max = 20, windowMs = 60_000) {
  const now = Date.now();
  const hits = (recent.get(key) || []).filter((t) => now - t < windowMs);
  hits.push(now);
  recent.set(key, hits);
  return hits.length > max;
}

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") return res.status(405).json({ error: "Método não permitido." });
  const requestId = randomUUID();
  try {
    const user = await requireUser(req.headers);
    const body = (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}) as { action?: string; cnpj?: string; tipos?: unknown };
    const cnpj = onlyDigits(body.cnpj);
    if (!isValidCnpj(cnpj)) return res.status(400).json({ error: "CNPJ inválido." });
    if (rateLimited(user.id)) return res.status(429).json({ error: "Muitas consultas em sequência. Aguarde um minuto." });

    if (body.action === "company") {
      let company: Company | null = null;
      let warning = "";
      try { company = await lookupCompany(cnpj); } catch (e) { warning = e instanceof Error ? e.message : "Dados cadastrais indisponíveis."; }
      audit("company", { requestId, user: user.id, cnpj, ok: Boolean(company) });
      const catalog = resolveCatalog(company).map(({ id, nome, orgao, categoria, escopo, modo, urlManual, motivoManual, validadeDias, opcional, implantado }) =>
        ({ id, nome, orgao, categoria, escopo, modo, urlManual, motivoManual, validadeDias, opcional, implantado }));
      return res.status(200).json({ requestId, company, catalog, warning });
    }

    if (body.action === "emit") {
      const tipos = Array.isArray(body.tipos) ? body.tipos.map(String).filter((t) => /^[a-z0-9_]{2,40}$/.test(t)).slice(0, 40) : null;
      let company: Company | null = null;
      try { company = await lookupCompany(cnpj); } catch { company = null; }
      audit("emit_start", { requestId, user: user.id, cnpj, tipos: tipos || "todas" });
      const results = await emit(cnpj, company, tipos, requestId);
      audit("emit_done", { requestId, user: user.id, cnpj, resumo: results.map((r) => `${r.tipo}:${r.status}`) });
      return res.status(200).json({ requestId, cnpj, company, results });
    }

    return res.status(400).json({ error: "Ação inválida." });
  } catch (error) {
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.message });
    audit("handler_error", { requestId, error: error instanceof Error ? error.message : String(error) });
    return res.status(500).json({ error: "Falha inesperada na Central de Certidões.", requestId });
  }
}
