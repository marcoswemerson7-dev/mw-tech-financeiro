// Cliente do Assistente de Emissão local (scripts/assistente-certidoes.mjs).
// O assistente roda no computador do usuário, abre o portal oficial num navegador visível,
// preenche o CNPJ, aguarda o usuário resolver CAPTCHA/login e devolve o PDF oficial capturado.

const BASE = "http://127.0.0.1:47321";

export type AssistantInfo = { ok: true; version: string; portais: string[] };

export async function detectAssistant(): Promise<AssistantInfo | null> {
  try {
    const r = await fetch(BASE + "/health", { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    const data = await r.json();
    return data?.ok ? data as AssistantInfo : null;
  } catch {
    return null;
  }
}

/** Abre o portal, preenche o CNPJ e espera (até 10 min) o PDF oficial. */
export async function assistedEmit(tipo: string, cnpj: string): Promise<{ pdf: Uint8Array; fonte: string }> {
  const r = await fetch(BASE + "/emitir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tipo, cnpj }),
    signal: AbortSignal.timeout(11 * 60 * 1000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || typeof data.pdf !== "string") throw new Error(data.error || "O assistente não capturou o PDF.");
  const pdf = Uint8Array.from(atob(data.pdf), (c) => c.charCodeAt(0));
  return { pdf, fonte: String(data.fonte || "") };
}
