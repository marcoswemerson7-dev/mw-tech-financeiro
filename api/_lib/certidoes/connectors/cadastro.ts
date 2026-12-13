import type { Connector } from "../types.js";

const br = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

/*
 * Consultas cadastrais sem PDF oficial (Simples Nacional e inscrição estadual).
 * O resultado vem dos dados abertos do CNPJ; o comprovante oficial continua
 * exigindo CAPTCHA, por isso a situação fica como "intervenção necessária".
 */
export const cadastroConnector: Connector = {
  id: "cadastro",
  tipos: ["simples", "sintegra"],
  timeoutMs: 1000,
  async run({ company }) {
    if (!company) {
      return ["simples", "sintegra"].map((tipo) => ({ tipo, status: "indisponivel" as const, detalhe: "Dados cadastrais indisponíveis para esta consulta." }));
    }
    const s = company.simples;
    const simples = !s || s.optante === null
      ? "Situação no Simples não informada pela base pública."
      : s.optante
        ? `Optante pelo Simples Nacional${s.dataOpcao ? " desde " + br(s.dataOpcao) : ""}${s.mei ? " (MEI)" : ""}.`
        : `Não optante pelo Simples Nacional${s.dataExclusao ? " (excluída em " + br(s.dataExclusao) + ")" : ""}.`;
    const ies = company.inscricoesEstaduais;
    const sintegra = ies.length
      ? ies.map((ie) => `IE ${ie.inscricao} (${ie.uf}) — ${ie.ativa ? "ativa" : "inativa"}`).join("; ")
      : "Nenhuma inscrição estadual encontrada na base pública.";
    return [
      { tipo: "simples", status: "intervencao", consulta: simples, detalhe: `Consulta automática: ${simples} Fonte: ${company.fonte}.` },
      { tipo: "sintegra", status: "intervencao", consulta: sintegra, detalhe: `Consulta automática: ${sintegra}.` },
    ];
  },
};
