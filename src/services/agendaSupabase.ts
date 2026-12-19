import { account } from "../lib/appwrite";

export type AgendaCloudItem = {
  id: string; date: string; time: string; title: string;
  category: string; notes: string; done: boolean; googleEventId?: string;
};

async function call(method: string, body?: unknown) {
  const jwt = await account.createJWT();
  const r = await fetch("/api/agenda", {
    method,
    headers: { "Content-Type": "application/json", "x-appwrite-jwt": jwt.jwt },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Agenda nuvem: ${r.status}`);
  return r.json();
}

export async function listAgendaSupabase(): Promise<AgendaCloudItem[]> {
  const rows = await call("GET");
  return (Array.isArray(rows) ? rows : []).map((x: Record<string, unknown>) => ({
    id: String(x.id),
    date: String(x.data),
    time: String(x.hora || "09:00").slice(0, 5),
    title: String(x.titulo || ""),
    category: String(x.categoria || "MW TECH"),
    notes: [x.local, x.notas].filter(Boolean).join(" — "),
    done: Boolean(x.feito),
    googleEventId: x.google_event_id ? String(x.google_event_id) : undefined,
  }));
}

export const saveAgendaSupabase = (item: AgendaCloudItem) => call("POST", item);
export const deleteAgendaSupabase = (id: string) => call("DELETE", { id });
