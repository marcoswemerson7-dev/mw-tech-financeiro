// Compatibilidade: POST /api/certificates-tcu { cnpj } → { pdf, razaoSocial, cnpj, sha256, results }
// A emissão usa o mesmo conector da Central (/api/certificates).
import { randomUUID } from "node:crypto";
import { AuthError, requireUser } from "./_lib/certidoes/auth.js";
import { isValidCnpj, onlyDigits } from "./_lib/certidoes/cnpj.js";
import { audit } from "./_lib/certidoes/http.js";
import { tcuConnector } from "./_lib/certidoes/connectors/tcu.js";

export const maxDuration = 60;
type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: { cnpj?: string } };
type Res = { setHeader: (k: string, v: string) => void; status: (n: number) => Res; json: (x: unknown) => void };

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Método não permitido." });
  const requestId = randomUUID();
  try {
    const user = await requireUser(req.headers);
    const cnpj = onlyDigits(req.body?.cnpj);
    if (!isValidCnpj(cnpj)) return res.status(400).json({ error: "CNPJ inválido." });
    const results = await tcuConnector.run({ cnpj, company: null, requestId });
    const main = results.find((r) => r.tipo === "tcu");
    audit("tcu_legacy", { requestId, user: user.id, cnpj, status: main?.status });
    if (!main?.pdf) return res.status(502).json({ error: "O TCU não retornou um PDF reconhecido." });
    return res.status(200).json({ pdf: main.pdf, cnpj, sha256: main.sha256, razaoSocial: "", results: results.map(({ pdf: _pdf, ...r }) => r) });
  } catch (error) {
    if (error instanceof AuthError) return res.status(error.status).json({ error: error.message });
    return res.status(503).json({ error: "Não foi possível concluir a consulta ao TCU. Tente novamente." });
  }
}
