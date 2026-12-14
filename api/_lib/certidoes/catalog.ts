import type { CertDefinition, Company } from "./types.js";

/*
 * Catálogo de certidões. Para incluir um órgão novo:
 *  1. adicione a definição aqui (modo "manual" já funciona: link oficial + envio do PDF);
 *  2. quando houver API/integração autorizada, crie um conector em ./connectors e
 *     registre-o em ./registry.ts, apontando `conector` para o id dele.
 *
 * Situação verificada em 13/12/2026 a partir da rede da Vercel (gru1):
 *  - TCU: API pública REST, devolve PDF oficial (cobre TCU, CNJ/CNIA, CEIS e CNEP).
 *  - Receita (Cartão CNPJ, Certidão Federal, Simples), TST (CNDT), Caixa (CRF) e SINTEGRA:
 *    emissão protegida por hCaptcha/reCAPTCHA → intervenção manual.
 *  - CGU: bloqueia acesso automatizado (HTTP 403) → intervenção manual.
 *  - SEFAZ-PI / PGE-PI: portal sem resposta para acesso de datacenter → intervenção manual.
 *  - TJPI: o antigo emissor "themisconsulta/certidao" foi desativado pelo tribunal.
 */

const CAPTCHA = "O órgão protege a emissão com CAPTCHA. Emita no portal oficial e envie o PDF aqui.";

export const CATALOG: CertDefinition[] = [
  { id: "cartao_cnpj", nome: "Cartão CNPJ", orgao: "Receita Federal", categoria: "Cadastral", escopo: "federal", modo: "manual",
    urlManual: "https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp",
    motivoManual: "Comprovante de Inscrição protegido por hCaptcha. Os dados cadastrais já foram consultados automaticamente." },
  { id: "federal", nome: "Certidão Federal (Tributos Federais e Dívida Ativa da União)", orgao: "Receita Federal / PGFN", categoria: "Fiscal", escopo: "federal", modo: "manual",
    urlManual: "https://servicos.receitafederal.gov.br/servico/certidoes/", motivoManual: CAPTCHA, validadeDias: 180 },
  { id: "cndt", nome: "Certidão Negativa de Débitos Trabalhistas (CNDT)", orgao: "Tribunal Superior do Trabalho", categoria: "Trabalhista", escopo: "federal", modo: "manual",
    urlManual: "https://cndt-certidao.tst.jus.br/", motivoManual: CAPTCHA, validadeDias: 180 },
  { id: "fgts", nome: "Certificado de Regularidade do FGTS (CRF)", orgao: "Caixa Econômica Federal", categoria: "Trabalhista", escopo: "federal", modo: "manual",
    urlManual: "https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf", motivoManual: CAPTCHA, validadeDias: 30 },
  { id: "tcu", nome: "Certidão Consolidada de Pessoa Jurídica", orgao: "TCU", categoria: "Integridade", escopo: "federal", modo: "automatico", conector: "tcu",
    urlManual: "https://certidoes-apf.apps.tcu.gov.br/" },
  { id: "ceis", nome: "Consulta CEIS — Empresas Inidôneas e Suspensas", orgao: "CGU / Portal da Transparência", categoria: "Integridade", escopo: "federal", modo: "automatico", conector: "tcu",
    urlManual: "https://portaldatransparencia.gov.br/sancoes/ceis" },
  { id: "cnep", nome: "Consulta CNEP — Empresas Punidas", orgao: "CGU / Portal da Transparência", categoria: "Integridade", escopo: "federal", modo: "automatico", conector: "tcu",
    urlManual: "https://portaldatransparencia.gov.br/sancoes/cnep" },
  { id: "cgu", nome: "Certidão Correcional", orgao: "CGU", categoria: "Integridade", escopo: "federal", modo: "manual",
    urlManual: "https://certidoes.cgu.gov.br/", motivoManual: "O portal da CGU bloqueia consultas automatizadas. Emita no portal oficial e envie o PDF aqui." },
  { id: "simples", nome: "Consulta Optante do Simples Nacional", orgao: "Receita Federal", categoria: "Cadastral", escopo: "federal", modo: "manual", conector: "cadastro",
    urlManual: "https://consopt.www8.receita.fazenda.gov.br/consultaoptantes",
    motivoManual: "O comprovante oficial é protegido por hCaptcha. A situação no Simples foi lida dos dados abertos do CNPJ." },
  { id: "sicaf", nome: "SICAF — Situação do Fornecedor", orgao: "Compras.gov.br", categoria: "Cadastro", escopo: "federal", modo: "manual", opcional: true,
    urlManual: "https://www3.comprasnet.gov.br/sicaf-web/index.jsf", motivoManual: "Exige login gov.br do representante da empresa." },

  { id: "sefaz_pi", nome: "Certidão de Situação Fiscal e Tributária", orgao: "SEFAZ-PI", categoria: "Fiscal", escopo: "estadual", modo: "manual",
    urlManual: "https://www.piauidigital.pi.gov.br/portal/servico/sefaz-informacoes-consultas", motivoManual: "Selecione CNDA e CSFT no portal Gov.PI Empresas. Emissão automática ainda não validada." },
  { id: "divida_ativa_pi", nome: "Certidão de Dívida Ativa Estadual", orgao: "PGE-PI / SEFAZ-PI", categoria: "Fiscal", escopo: "estadual", modo: "manual",
    urlManual: "https://www.piauidigital.pi.gov.br/portal/servico/sefaz-informacoes-consultas", motivoManual: "Selecione CNDA e CSFT no portal Gov.PI Empresas. Emissão automática ainda não validada." },
  { id: "sintegra", nome: "Consulta de Inscrição Estadual (SINTEGRA)", orgao: "SEFAZ / SINTEGRA", categoria: "Cadastral", escopo: "estadual", modo: "manual", conector: "cadastro",
    urlManual: "http://www.sintegra.gov.br/", motivoManual: "Comprovante SINTEGRA protegido por CAPTCHA. A inscrição estadual foi lida dos dados abertos do CNPJ." },
  { id: "falencia_tjpi", nome: "Certidão de Falência e Concordata", orgao: "TJPI", categoria: "Jurídica", escopo: "estadual", modo: "manual",
    urlManual: "https://europa.tjpi.jus.br/certidao/unificada", motivoManual: "Plataforma Europa do TJPI: informe razão social e CNPJ, selecione a certidão correspondente e conclua a emissão oficial." },
  { id: "tcepi_inidoneidade", nome: "Certidão de Inidoneidade", orgao: "TCE-PI", categoria: "Integridade", escopo: "estadual", modo: "manual",
    urlManual: "https://www.tcepi.tc.br/", motivoManual: "Sem API pública. Emita no portal do TCE-PI e envie o PDF aqui." },
  { id: "tcepi_cnd", nome: "Certidão Negativa de Débitos — TCE-PI", orgao: "TCE-PI", categoria: "Integridade", escopo: "estadual", modo: "manual", opcional: true,
    urlManual: "https://www.tcepi.tc.br/", motivoManual: "Aplicável a quem recebe recursos públicos. Emita no portal do TCE-PI e envie o PDF aqui." },
  { id: "junta", nome: "Certidão Simplificada da Junta Comercial", orgao: "JUCEPI", categoria: "Cadastral", escopo: "estadual", modo: "manual", opcional: true,
    urlManual: "https://www.jucepi.pi.gov.br/", motivoManual: "Emissão com login gov.br e, em alguns casos, taxa. Nenhuma cobrança é feita pelo sistema." },

  { id: "municipal", nome: "Certidão Negativa Municipal", orgao: "Prefeitura", categoria: "Fiscal", escopo: "municipal", modo: "manual",
    motivoManual: "Emissão no portal tributário do município. Envie o PDF aqui." },
];

/** Tipos estaduais implantados por UF. Outras UFs aparecem como "Integração pendente". */
const STATE_ISSUERS: Record<string, string[]> = {
  PI: ["sefaz_pi", "divida_ativa_pi", "sintegra", "falencia_tjpi", "tcepi_inidoneidade", "tcepi_cnd", "junta"],
};

/** Portais municipais conhecidos (chave: UF + nome sem acento). */
const MUNICIPAL_PORTALS: Record<string, { orgao: string; url: string }> = {
  "PI:RIBEIRO GONCALVES": { orgao: "Prefeitura de Ribeiro Gonçalves", url: "https://ribeirogoncalves.pi.gov.br/" },
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

export type ResolvedDefinition = CertDefinition & { aplicavel: boolean; implantado: boolean };

/** Seleciona os emissores conforme UF e município da empresa. */
export function resolveCatalog(company: Company | null): ResolvedDefinition[] {
  const uf = company?.uf || "";
  const stateIds = new Set(STATE_ISSUERS[uf] || []);
  const out: ResolvedDefinition[] = [];
  for (const def of CATALOG) {
    if (def.escopo === "federal") { out.push({ ...def, aplicavel: true, implantado: true }); continue; }
    if (def.escopo === "estadual") {
      if (def.id === "sintegra") {
        // SINTEGRA é nacional; o link estadual é o mesmo para qualquer UF.
        out.push({ ...def, orgao: uf ? `SEFAZ-${uf} / SINTEGRA` : def.orgao, aplicavel: true, implantado: true });
        continue;
      }
      if (stateIds.has(def.id)) out.push({ ...def, aplicavel: true, implantado: true });
      continue;
    }
    if (def.escopo === "municipal") {
      const portal = company ? MUNICIPAL_PORTALS[`${uf}:${norm(company.municipio)}`] : undefined;
      const cidade = company?.municipio ? `${company.municipio}/${uf}` : "";
      out.push({
        ...def,
        orgao: portal?.orgao || (cidade ? `Prefeitura de ${cidade}` : def.orgao),
        urlManual: portal?.url,
        motivoManual: portal ? def.motivoManual : "Portal tributário deste município ainda não cadastrado na Central.",
        aplicavel: true,
        implantado: Boolean(portal),
      });
    }
  }
  if (uf && !STATE_ISSUERS[uf]) {
    out.push({
      id: `estadual_${uf.toLowerCase()}`, nome: `Certidões estaduais (${uf})`, orgao: `SEFAZ-${uf}`, categoria: "Fiscal",
      escopo: "estadual", modo: "manual", motivoManual: `Emissores estaduais de ${uf} ainda não implantados na Central.`,
      aplicavel: true, implantado: false,
    });
  }
  return out;
}
