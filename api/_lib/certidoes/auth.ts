export type AuthUser = { id: string; email: string };

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Valida o JWT do Appwrite e, se configurado, restringe o acesso a uma lista de e-mails.
 * MW_CERTIDOES_ALLOWED_EMAILS tem prioridade; na ausência, usa MW_FINANCE_DRIVE_ALLOWED_EMAILS
 * (mesmo grupo autorizado do módulo Financeiro).
 */
export async function requireUser(headers: Record<string, string | string[] | undefined>): Promise<AuthUser> {
  const rawHeader = Array.isArray(headers.authorization) ? headers.authorization[0] : headers.authorization;
  const jwt = String(rawHeader || "").replace(/^Bearer\s+/i, "").trim();
  const project = process.env.APPWRITE_PROJECT_ID || process.env.VITE_APPWRITE_PROJECT_ID;
  const endpoint = (process.env.APPWRITE_ENDPOINT || process.env.VITE_APPWRITE_ENDPOINT || "https://cloud.appwrite.io/v1").replace(/\/$/, "");
  if (!jwt) throw new AuthError("Sessão necessária.", 401);
  if (!project) throw new AuthError("Appwrite não configurado no servidor.", 503);
  const response = await fetch(endpoint + "/account", {
    headers: { "X-Appwrite-Project": project, "X-Appwrite-JWT": jwt },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!response) throw new AuthError("Não foi possível validar a sessão.", 503);
  if (!response.ok) throw new AuthError("Sessão inválida ou expirada.", 401);
  const user = await response.json() as { $id?: string; email?: string };
  const email = String(user.email || "").toLowerCase();
  const list = (process.env.MW_CERTIDOES_ALLOWED_EMAILS || process.env.MW_FINANCE_DRIVE_ALLOWED_EMAILS || "")
    .split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (list.length && !list.includes(email)) throw new AuthError("Acesso à Central de Certidões não autorizado.", 403);
  return { id: String(user.$id || ""), email };
}
