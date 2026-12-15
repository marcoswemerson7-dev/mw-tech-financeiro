// Confere se o PDF recebido pertence ao CNPJ consultado, lendo o texto do próprio documento (pdf.js, carregado sob demanda).

export type VerificacaoCnpj = {
  resultado: "confirmado" | "raiz" | "divergente" | "sem_texto" | "falha";
  detalhe: string;
  encontrados: string[];
};

const dig = (v: string) => v.replace(/\D/g, "");
const fmt = (d: string) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

function cnpjValido(d: string) {
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (base: string, w: number[]) => { const n = w.reduce((s, x, i) => s + x * Number(base[i]), 0) % 11; return n < 2 ? 0 : 11 - n; };
  return dv(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && dv(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}

async function extrairTexto(bytes: Uint8Array, maxPaginas = 6) {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const tarefa = pdfjs.getDocument({ data: bytes.slice() });
  const doc = await tarefa.promise;
  try {
    const partes: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, maxPaginas); i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      partes.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" "));
    }
    return partes.join("\n");
  } finally { void tarefa.destroy(); }
}

/** Analisa um texto já extraído (exportado para testes). */
export function analisarTexto(texto: string, cnpj: string): VerificacaoCnpj {
  const alvo = dig(cnpj);
  const compacto = texto.replace(/\s+/g, "");
  if (dig(texto).length < 8) return { resultado: "sem_texto", detalhe: "O PDF não tem texto legível (imagem digitalizada). Confira o CNPJ visualmente.", encontrados: [] };
  const padrao = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|(?<!\d)\d{14}(?!\d)/g;
  const encontrados = [...new Set([...(texto.match(padrao) || []), ...(compacto.match(padrao) || [])].map(dig).filter(cnpjValido))];
  const alvoRe = new RegExp(`${alvo.slice(0, 2)}\\.?${alvo.slice(2, 5)}\\.?${alvo.slice(5, 8)}\\/?${alvo.slice(8, 12)}-?${alvo.slice(12)}`);
  if (encontrados.includes(alvo) || alvoRe.test(compacto)) return { resultado: "confirmado", detalhe: `CNPJ ${fmt(alvo)} encontrado no documento.`, encontrados: encontrados.map(fmt) };
  const outros = encontrados.filter((d) => d !== alvo);
  const raizRe = new RegExp(`${alvo.slice(0, 2)}\\.${alvo.slice(2, 5)}\\.${alvo.slice(5, 8)}(?!\\d|\\.\\d|\\/\\d)`);
  if (raizRe.test(compacto) && !outros.some((d) => d.slice(0, 8) !== alvo.slice(0, 8))) {
    return { resultado: "raiz", detalhe: `Documento emitido para a raiz ${fmt(alvo).slice(0, 10)} (abrange os estabelecimentos do CNPJ).`, encontrados: outros.map(fmt) };
  }
  if (outros.length) return { resultado: "divergente", detalhe: `O documento é do CNPJ ${outros.map(fmt).join(", ")}, não de ${fmt(alvo)}.`, encontrados: outros.map(fmt) };
  return { resultado: "sem_texto", detalhe: `CNPJ ${fmt(alvo)} não localizado no texto do PDF. Confira visualmente antes de arquivar.`, encontrados: [] };
}

export async function verificarCnpjNoPdf(bytes: Uint8Array, cnpj: string): Promise<VerificacaoCnpj> {
  try { return analisarTexto(await extrairTexto(bytes), cnpj); }
  catch (e) { return { resultado: "falha", detalhe: "Não foi possível ler o texto do PDF: " + (e instanceof Error ? e.message : String(e)), encontrados: [] }; }
}

export const cnpjAceito = (v: VerificacaoCnpj) => v.resultado === "confirmado" || v.resultado === "raiz";
