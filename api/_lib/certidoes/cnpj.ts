import { fetchWithRetry } from "./http.js";
import type { Company } from "./types.js";

export function isValidCnpj(value: string) {
  if (!/^\d{14}$/.test(value) || /^(\d)\1+$/.test(value)) return false;
  const digit = (base: string, weights: number[]) => {
    const n = weights.reduce((sum, w, i) => sum + w * Number(base[i]), 0) % 11;
    return n < 2 ? 0 : 11 - n;
  };
  return digit(value, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(value[12])
    && digit(value, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(value[13]);
}

export const onlyDigits = (value: unknown) => String(value ?? "").replace(/\D/g, "");

const str = (value: unknown) => (value === null || value === undefined ? "" : String(value).trim());
const bool = (value: unknown): boolean | null => {
  if (value === true || value === false) return value;
  const s = str(value).toLowerCase();
  if (s === "sim") return true;
  if (s === "não" || s === "nao") return false;
  return null;
};

/** BrasilAPI: espelho gratuito dos dados abertos do CNPJ (Receita Federal). */
async function fromBrasilApi(cnpj: string): Promise<Company> {
  const { response } = await fetchWithRetry(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { timeoutMs: 12000, retries: 1, headers: { Accept: "application/json" } });
  if (response.status === 404) throw Object.assign(new Error("CNPJ não encontrado na base da Receita Federal."), { notFound: true });
  if (!response.ok) throw new Error(`BrasilAPI HTTP ${response.status}`);
  const d = await response.json() as Record<string, unknown>;
  return {
    cnpj,
    razaoSocial: str(d.razao_social),
    nomeFantasia: str(d.nome_fantasia),
    municipio: str(d.municipio),
    uf: str(d.uf).toUpperCase(),
    codigoIbge: str(d.codigo_municipio_ibge),
    situacaoCadastral: str(d.descricao_situacao_cadastral),
    dataSituacaoCadastral: str(d.data_situacao_cadastral),
    naturezaJuridica: str(d.natureza_juridica),
    porte: str(d.porte),
    simples: {
      optante: bool(d.opcao_pelo_simples),
      dataOpcao: str(d.data_opcao_pelo_simples),
      dataExclusao: str(d.data_exclusao_do_simples),
      mei: bool(d.opcao_pelo_mei),
    },
    inscricoesEstaduais: [],
    fonte: "BrasilAPI (dados abertos CNPJ — Receita Federal)",
    consultadoEm: new Date().toISOString(),
  };
}

/** CNPJ.ws (API pública gratuita): inclui inscrições estaduais e situação no Simples. */
async function fromCnpjWs(cnpj: string): Promise<Company> {
  const { response } = await fetchWithRetry(`https://publica.cnpj.ws/cnpj/${cnpj}`, { timeoutMs: 12000, retries: 0, headers: { Accept: "application/json" } });
  if (response.status === 404) throw Object.assign(new Error("CNPJ não encontrado."), { notFound: true });
  if (!response.ok) throw new Error(`CNPJ.ws HTTP ${response.status}`);
  const d = await response.json() as any;
  const e = d.estabelecimento || {};
  return {
    cnpj,
    razaoSocial: str(d.razao_social),
    nomeFantasia: str(e.nome_fantasia),
    municipio: str(e.cidade?.nome).toUpperCase(),
    uf: str(e.estado?.sigla).toUpperCase(),
    codigoIbge: str(e.cidade?.ibge_id),
    situacaoCadastral: str(e.situacao_cadastral),
    dataSituacaoCadastral: str(e.data_situacao_cadastral),
    naturezaJuridica: str(d.natureza_juridica?.descricao),
    porte: str(d.porte?.descricao),
    simples: d.simples ? {
      optante: bool(d.simples.simples),
      dataOpcao: str(d.simples.data_opcao_simples),
      dataExclusao: str(d.simples.data_exclusao_simples),
      mei: bool(d.simples.mei),
    } : null,
    inscricoesEstaduais: Array.isArray(e.inscricoes_estaduais)
      ? e.inscricoes_estaduais.map((ie: any) => ({ inscricao: str(ie.inscricao_estadual), uf: str(ie.estado?.sigla).toUpperCase(), ativa: ie.ativo === true }))
      : [],
    fonte: "CNPJ.ws (dados abertos CNPJ — Receita Federal)",
    consultadoEm: new Date().toISOString(),
  };
}

/**
 * Dados cadastrais por CNPJ. Usa BrasilAPI e complementa com CNPJ.ws (inscrições estaduais).
 * Se uma fonte falhar, a outra é usada; ambas são gratuitas e não exigem chave.
 */
export async function lookupCompany(cnpj: string): Promise<Company> {
  const [primary, secondary] = await Promise.allSettled([fromBrasilApi(cnpj), fromCnpjWs(cnpj)]);
  if (primary.status === "fulfilled") {
    const company = primary.value;
    if (secondary.status === "fulfilled") {
      company.inscricoesEstaduais = secondary.value.inscricoesEstaduais;
      if (!company.simples || company.simples.optante === null) company.simples = secondary.value.simples;
      company.fonte += " + CNPJ.ws";
    }
    return company;
  }
  if (secondary.status === "fulfilled") return secondary.value;
  const notFound = [primary.reason, secondary.reason].some((r) => (r as { notFound?: boolean })?.notFound);
  throw new Error(notFound ? "CNPJ não encontrado na base da Receita Federal." : "Serviços de dados cadastrais indisponíveis no momento.");
}
