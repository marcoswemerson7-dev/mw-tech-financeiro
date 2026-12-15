// Cliente da extensão Chrome "MW Certidões" (extensions/mw-certidoes).
// A extensão injeta uma ponte nesta página; a conversa é por window.postMessage na mesma origem.
// Cada pedido de emissão gera uma solicitação própria (id criado pela extensão) que acompanha
// abertura do portal → CNPJ preenchido → documento capturado → entregue.

const CANAL = "mw-certidoes";

export type ExtensaoInfo = { versao: string; portais: string[]; solicitacoes: ExtensaoStatus[] };
export type ExtensaoStatusCodigo = "aberta" | "cnpj_preenchido" | "documento_capturado" | "entregue" | "cancelada" | "expirada" | "erro";
export type ExtensaoStatus = { requestId: string; tipo: string; cnpj: string; status: ExtensaoStatusCodigo; detalhe: string; criadoEm: number; atualizadoEm: number };
export type ExtensaoDocumento = {
  requestId: string; tipo: string; cnpj: string; nome: string; pdf: string; sha256: string; tamanho: number;
  metodo: "impressao" | "download" | "importacao"; fonte: string; url: string; capturadoEm: number;
  /** true quando a extensão conferiu o título do documento e o CNPJ na própria página do portal. */
  verificacaoPagina: boolean | null; versaoExtensao: string;
};
export type ExtensaoEvento = { evento: "status"; dados: ExtensaoStatus } | { evento: "documento"; dados: ExtensaoDocumento } | { evento: "pronta"; dados: { versao: string } };

export const EXTENSAO_ATIVA: ExtensaoStatusCodigo[] = ["aberta", "cnpj_preenchido", "documento_capturado"];
export const EXTENSAO_ZIP = "/extensoes/mw-certidoes.zip";

let seq = 0;
const pendentes = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number }>();
const ouvintes = new Set<(e: ExtensaoEvento) => void>();
let instalado = false;

function instalar() {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  window.addEventListener("message", (ev) => {
    const m = ev.data;
    if (ev.source !== window || ev.origin !== window.location.origin || !m || m.canal !== CANAL || m.para !== "central") return;
    if (m.id && pendentes.has(m.id)) {
      const p = pendentes.get(m.id)!;
      pendentes.delete(m.id);
      window.clearTimeout(p.timer);
      if (m.ok) p.resolve(m.dados); else p.reject(new Error(m.erro || "Falha na extensão MW Certidões."));
    } else if (m.evento) {
      for (const fn of ouvintes) fn({ evento: m.evento, dados: m.dados } as ExtensaoEvento);
    }
  });
}

function chamar<T>(acao: string, dados: Record<string, unknown> = {}, timeoutMs = 4000): Promise<T> {
  instalar();
  const id = `c${Date.now().toString(36)}${(seq++).toString(36)}`;
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => { pendentes.delete(id); reject(new Error("Extensão MW Certidões não respondeu.")); }, timeoutMs);
    pendentes.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
    window.postMessage({ canal: CANAL, para: "extensao", id, acao, dados }, window.location.origin);
  });
}

/** Detecta a extensão (resposta em até ~1 s). Também reenvia documentos que a Central ainda não recebeu. */
export async function detectarExtensao(): Promise<ExtensaoInfo | null> {
  try { return await chamar<ExtensaoInfo>("hello", {}, 1200); } catch { return null; }
}

export const solicitarEmissao = (tipo: string, cnpj: string) => chamar<ExtensaoStatus>("solicitar", { tipo, cnpj: cnpj.replace(/\D/g, "") }, 8000);
export const cancelarSolicitacao = (requestId: string) => chamar<ExtensaoStatus>("cancelar", { requestId });
/** Confirma que o documento foi guardado (a extensão apaga a cópia dela) ou informa a recusa. */
export const confirmarRecebimento = (requestId: string, recusado?: string) => chamar<ExtensaoStatus>("confirmar_recebimento", { requestId, recusado });

export function aoEventoDaExtensao(fn: (e: ExtensaoEvento) => void) {
  instalar();
  ouvintes.add(fn);
  return () => { ouvintes.delete(fn); };
}
