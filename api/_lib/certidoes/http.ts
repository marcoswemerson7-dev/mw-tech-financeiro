import { createHash } from "node:crypto";

export class UpstreamError extends Error {
  status: number;
  retryable: boolean;
  constructor(message: string, status = 0, retryable = true) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * fetch com timeout por tentativa e novas tentativas controladas
 * (somente para falhas de rede, 429 e 5xx), com backoff exponencial.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit & { timeoutMs?: number; retries?: number } = {},
): Promise<{ response: Response; attempts: number }> {
  const { timeoutMs = 20000, retries = 2, ...rest } = init;
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        ...rest,
        headers: { "User-Agent": "MW-TECH-CONTROL/1.0 (+central-de-certidoes)", ...(rest.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 429 || response.status >= 500) {
        throw new UpstreamError(`HTTP ${response.status}`, response.status, true);
      }
      return { response, attempts: attempt };
    } catch (error) {
      lastError = error;
      const retryable = !(error instanceof UpstreamError) || error.retryable;
      if (!retryable || attempt > retries) break;
      await sleep(400 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250));
    }
  }
  if (lastError instanceof UpstreamError) throw lastError;
  const name = (lastError as { name?: string })?.name;
  throw new UpstreamError(name === "TimeoutError" || name === "AbortError" ? "Tempo limite excedido" : "Falha de conexão", 0, true);
}

/** Executa tarefas com limite de concorrência, preservando a ordem dos resultados. */
export async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Valida base64 de PDF e devolve os bytes, ou null se não for um PDF. */
export function decodePdf(base64: unknown, maxBytes = 4_000_000): Uint8Array | null {
  if (typeof base64 !== "string") return null;
  const raw = base64.replace(/^data:application\/pdf;base64,/i, "").replace(/\s/g, "");
  if (!raw || raw.length > Math.ceil(maxBytes * 4 / 3) || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null;
  const bytes = Buffer.from(raw, "base64");
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return null;
  return new Uint8Array(bytes);
}

/** Registro de auditoria estruturado (aparece nos logs de runtime da Vercel). Nunca inclui PDFs ou tokens. */
export function audit(event: string, data: Record<string, unknown>) {
  console.log(JSON.stringify({ scope: "certidoes", event, at: new Date().toISOString(), ...data }));
}
