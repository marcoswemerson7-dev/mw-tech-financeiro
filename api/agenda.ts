// MW TECH Control — agenda no Supabase (ponte segura).
// O navegador nunca vê a chave secreta: ela fica em variável de ambiente da Vercel.
// Exige login válido no Appwrite (JWT) até a migração completa do login.
type VercelRequest = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type VercelResponse = { status: (c: number) => VercelResponse; setHeader: (n: string, v: string) => void; json: (b: unknown) => void };

const SUPABASE_URL = process.env.SUPABASE_CONTROL_URL || "https://qclawbwfrqcwtegkvkmy.supabase.co";
const SUPABASE_KEY = process.env.SUPABASE_CONTROL_SECRET_KEY || "";
const APPWRITE_ENDPOINT = process.env.APPWRITE_ENDPOINT || "https://cloud.appwrite.io/v1";
const APPWRITE_PROJECT = process.env.APPWRITE_PROJECT_ID || process.env.VITE_APPWRITE_PROJECT_ID || "";

async function loggedIn(req: VercelRequest): Promise<boolean> {
  const jwt = String(req.headers["x-appwrite-jwt"] || "");
  if (!jwt || !APPWRITE_PROJECT) return false;
  const r = await fetch(`${APPWRITE_ENDPOINT}/account`, {
    headers: { "X-Appwrite-Project": APPWRITE_PROJECT, "X-Appwrite-JWT": jwt },
  });
  return r.ok;
}

async function supabase(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/agenda_itens${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_KEY,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers || {}),
    },
  });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (!SUPABASE_KEY) return res.status(503).json({ error: "SUPABASE_CONTROL_SECRET_KEY não configurada na Vercel." });
  if (!(await loggedIn(req))) return res.status(401).json({ error: "Faça login para acessar a agenda." });

  if (req.method === "GET") {
    const r = await supabase("?select=*&order=data.asc,hora.asc&limit=500");
    return res.status(r.status).json(r.body);
  }
  if (req.method === "POST") {
    const item = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) as Record<string, unknown>;
    const row = {
      id: item.id || undefined,
      google_event_id: item.googleEventId || null,
      titulo: String(item.title || "").slice(0, 300),
      data: item.date,
      hora: item.time || null,
      categoria: item.category || null,
      notas: item.notes || null,
      local: item.location || null,
      feito: Boolean(item.done),
      origem: "control",
      atualizado_em: new Date().toISOString(),
    };
    if (!row.titulo || !row.data) return res.status(400).json({ error: "Título e data são obrigatórios." });
    const r = await supabase("?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(row),
    });
    return res.status(r.status).json(r.body);
  }
  if (req.method === "DELETE") {
    const id = String((req.body as { id?: string })?.id || "");
    if (!id) return res.status(400).json({ error: "Informe o id." });
    const r = await supabase(`?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    return res.status(r.status).json(r.body);
  }
  return res.status(405).json({ error: "Método não permitido." });
}
