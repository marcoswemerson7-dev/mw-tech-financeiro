import { decodePdf, fetchWithRetry, sha256, UpstreamError } from "../http.js";
import { onlyDigits } from "../cnpj.js";
import type { CertStatus, Connector, ConnectorResult } from "../types.js";

/*
 * TCU — Consulta Consolidada de Pessoa Jurídica (API pública, sem chave).
 * GET https://certidoes-apf.apps.tcu.gov.br/api/rest/publico/certidoes/{CNPJ}?seEmitirPDF=true
 *
 * Resposta real validada em 13/12/2026:
 * {
 *   certidaoPDF: string (base64 do PDF),
 *   cnpj: "00.000.000/0001-91" (com máscara),
 *   razaoSocial, nomeFantasia, seCnpjEncontradoNaBaseTcu: boolean,
 *   dataHoraGeracaoInMillis: number, uf: string | null,
 *   certidoes: [{ emissor: "TCU"|"CNJ"|"Portal da Transparência", tipo: "Inidôneos"|"CNIA"|"CEIS"|"CNEP",
 *                 descricao, situacao: "NADA_CONSTA"|..., dataHoraEmissao: "dd/MM/yyyy HH:mm",
 *                 linkConsultaManual, observacao, tempoGeracao }]
 * }
 * O documento é uma consulta pontual: não traz prazo de validade nem código de controle.
 */

type TcuItem = { dataHoraEmissao?: string; emissor?: string; tipo?: string; descricao?: string; situacao?: string; observacao?: string | null; linkConsultaManual?: string };

export function mapSituacao(situacao: string | undefined): CertStatus {
  const s = String(situacao || "").toUpperCase();
  if (s === "NADA_CONSTA") return "negativa";
  if (s === "CONSTA") return "positiva";
  return "indisponivel";
}

const label = (situacao?: string) => String(situacao || "não informada").replace(/_/g, " ").toLowerCase();

function officialDate(raw: unknown): string | undefined {
  const valid = (ms: number) => Number.isFinite(ms) && ms >= Date.UTC(2000, 0, 1) && ms <= Date.now() + 86400000;
  if (typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw))) {
    const n = Number(raw);
    const ms = n < 100000000000 ? n * 1000 : n;
    if (valid(ms)) return new Date(ms).toISOString();
  }
  // Datas das bases consultadas não equivalem à geração do PDF consolidado.
  return undefined;
}

export const tcuConnector: Connector = {
  id: "tcu",
  tipos: ["tcu", "ceis", "cnep"],
  timeoutMs: 50000,
  async run({ cnpj }) {
    const started = Date.now();
    const { response, attempts } = await fetchWithRetry(
      `https://certidoes-apf.apps.tcu.gov.br/api/rest/publico/certidoes/${cnpj}?seEmitirPDF=true`,
      { headers: { Accept: "application/json" }, timeoutMs: 35000, retries: 4 },  // TCU reinicia conexões de forma intermitente (validado em gru1 e iad1)
    );
    if (!response.ok) throw new UpstreamError(`TCU recusou a consulta (HTTP ${response.status}).`, response.status, false);
    const data = await response.json() as {
      certidaoPDF?: string; cnpj?: string; razaoSocial?: string; dataHoraGeracaoInMillis?: number | string;
      seCnpjEncontradoNaBaseTcu?: boolean; certidoes?: TcuItem[];
    };
    if (onlyDigits(data.cnpj).padStart(14, "0") !== cnpj) throw new UpstreamError("O CNPJ retornado pelo TCU não confere com o consultado.", 502, false);
    const bytes = decodePdf(data.certidaoPDF);
    if (!bytes) throw new UpstreamError("O TCU não retornou um PDF válido.", 502, true);

    const pdf = Buffer.from(bytes).toString("base64");
    const hash = sha256(bytes);
    const emissao = officialDate(data.dataHoraGeracaoInMillis);
    const items = Array.isArray(data.certidoes) ? data.certidoes : [];
    const find = (tipo: string) => items.find((i) => String(i.tipo || "").toUpperCase() === tipo);
    const common = { emissao, tentativas: attempts, duracaoMs: Date.now() - started };

    const statuses = items.map((i) => mapSituacao(i.situacao));
    const overall: CertStatus = !items.length ? "indisponivel"
      : statuses.includes("positiva") ? "positiva"
      : statuses.every((s) => s === "negativa") && ["INIDÔNEOS", "CNIA", "CEIS", "CNEP"].every((key) => items.some((i) => String(i.tipo || "").toUpperCase() === key)) ? "negativa"
      : "indisponivel";
    const resumo = items.map((i) => `${i.emissor || ""} ${i.tipo || ""}: ${label(i.situacao)}`.trim()).join(" · ");

    const results: ConnectorResult[] = [{
      tipo: "tcu", status: overall, pdf, sha256: hash, ...common,
      detalhe: (data.seCnpjEncontradoNaBaseTcu === false ? "CNPJ não localizado na base do TCU. " : "") + (resumo || "PDF oficial recebido do TCU."),
    }];
    for (const [tipo, key] of [["ceis", "CEIS"], ["cnep", "CNEP"]] as const) {
      const item = find(key);
      results.push(item
        ? { tipo, status: mapSituacao(item.situacao), pdfDe: "tcu", sha256: hash, ...common,
            detalhe: `Resultado na Consulta Consolidada TCU: ${label(item.situacao)}.${item.observacao ? " " + item.observacao : ""}` }
        : { tipo, status: "indisponivel", detalhe: `O TCU não retornou o resultado do ${key} nesta consulta.`, ...common });
    }
    return results;
  },
};
