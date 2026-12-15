// MW Certidões — portais oficiais suportados (compartilhado pelo service worker e pelos content scripts).
// A extensão só abre estes endereços e só atua nestes hosts. Nada é feito em outros sites.
//
// captura:
//   "impressao" — o portal mostra o documento como página com botão "Imprimir". A pedido do usuário,
//                 a extensão gera a impressão oficial da página (a mesma de Ctrl+P → Salvar como PDF),
//                 somente se a página tiver o título do documento e o CNPJ da solicitação.
//   "download"  — o portal entrega um PDF. A extensão recebe o PDF que o próprio portal gerou no navegador;
//                 quando o portal baixa o arquivo direto do servidor, o usuário arrasta o PDF para o painel.
// Em todos os portais: o usuário resolve o CAPTCHA e clica em emitir. Nenhum CAPTCHA é contornado.
(function () {
  const PORTAIS = {
    cartao_cnpj: {
      nome: "Cartão CNPJ",
      orgao: "Receita Federal",
      url: "https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp",
      hosts: ["solucoes.receita.fazenda.gov.br"],
      captura: "impressao",
      // Título impresso no comprovante oficial.
      marcador: "COMPROVANTE\\s+DE\\s+INSCRI[CÇ][AÃ]O\\s+E\\s+DE\\s+SITUA[CÇ][AÃ]O\\s+CADASTRAL",
      campos: ['input[name="cnpj" i]', "input#cnpj"],
      instrucao: "Resolva o CAPTCHA e clique em Consultar. Na página do comprovante, clique em “Enviar impressão oficial”.",
    },
    federal: {
      nome: "Certidão Federal (Tributos Federais e Dívida Ativa da União)",
      orgao: "Receita Federal / PGFN",
      url: "https://servicos.receitafederal.gov.br/servico/certidoes/#/home/cnpj",
      hosts: ["servicos.receitafederal.gov.br"],
      captura: "download",
      campos: ['input[formcontrolname="niContribuinte"]', 'input[formcontrolname*="cnpj" i]', 'input[id*="cnpj" i]', 'input[name*="cnpj" i]', 'input[placeholder*="CNPJ" i]'],
      instrucao: "Resolva o CAPTCHA e clique para emitir a certidão. O PDF entregue pelo portal volta automaticamente à Central.",
    },
    cndt: {
      nome: "Certidão Negativa de Débitos Trabalhistas (CNDT)",
      orgao: "Tribunal Superior do Trabalho",
      url: "https://cndt-certidao.tst.jus.br/inicio.faces",
      hosts: ["cndt-certidao.tst.jus.br"],
      captura: "download",
      campos: ['input[id$="cpfCnpj"]', 'input[name$="cpfCnpj"]', 'input[id*="cnpj" i]', 'input[name*="cnpj" i]'],
      instrucao: "Clique em “Emitir Certidão”, resolva o CAPTCHA e emita. O TST baixa o PDF direto do servidor: arraste o arquivo baixado para este painel.",
    },
    fgts: {
      nome: "Certificado de Regularidade do FGTS (CRF)",
      orgao: "Caixa Econômica Federal",
      url: "https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf",
      hosts: ["consulta-crf.caixa.gov.br"],
      captura: "impressao",
      marcador: "Certificado\\s+de\\s+Regularidade\\s+do\\s+FGTS",
      campos: ['input[id$="txtInscricao1"]', 'input[name$="txtInscricao1"]', 'input[id*="inscricao" i]', 'input[id*="cnpj" i]'],
      instrucao: "Resolva o CAPTCHA e consulte. Abra “Certificado de Regularidade do FGTS” → Visualizar e clique em “Enviar impressão oficial”.",
    },
  };

  const digitos = (v) => String(v || "").replace(/\D/g, "");
  const cnpjValido = (v) => {
    const d = digitos(v);
    if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    const dv = (base, pesos) => { const n = pesos.reduce((s, p, i) => s + p * Number(base[i]), 0) % 11; return n < 2 ? 0 : 11 - n; };
    return dv(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && dv(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
  };
  const mascara = (v) => digitos(v).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  /** Expressão que encontra o CNPJ no texto com ou sem pontuação (e com espaços entre os blocos). */
  const regexCnpj = (v) => {
    const d = digitos(v);
    return new RegExp(`(^|\\D)${d.slice(0, 2)}\\s*\\.?\\s*${d.slice(2, 5)}\\s*\\.?\\s*${d.slice(5, 8)}\\s*\\/?\\s*${d.slice(8, 12)}\\s*-?\\s*${d.slice(12)}(\\D|$)`);
  };
  const portalDoHost = (host) => Object.entries(PORTAIS).find(([, p]) => p.hosts.includes(host))?.[0] || null;

  globalThis.MW_PORTAIS = PORTAIS;
  globalThis.MW_UTIL = { digitos, cnpjValido, mascara, regexCnpj, portalDoHost };
})();
