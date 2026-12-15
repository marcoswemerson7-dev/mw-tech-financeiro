#!/usr/bin/env node
// Teste ponta a ponta da extensão MW Certidões com a Central de Certidões real (build de produção).
//
// • Chrome com a extensão carregada (cópia de teste com a permissão "debugger" já concedida, porque o
//   diálogo de permissão do Chrome não pode ser clicado por automação);
// • Central compilada com `vite build`, servida em http://localhost:4173;
// • Appwrite, /api/certificates e Supabase simulados (com o Supabase "fora do ar" e depois "no ar");
// • páginas de teste no endereço dos portais oficiais (o teste faz o papel do usuário: marca o "CAPTCHA" e emite).
//
// Uso:  xvfb-run -a npm run extensao:teste      (Linux sem tela)   |   npm run extensao:teste   (Windows/macOS)
// Variáveis: MW_PLAYWRIGHT=<caminho do playwright/index.mjs>  MW_E2E_SEM_BUILD=1  MW_E2E_SAIDA=<pasta de capturas>
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts } from "pdf-lib";

const { chromium } = await import(process.env.MW_PLAYWRIGHT || "playwright");
const RAIZ = fileURLToPath(new URL("../../../", import.meta.url));
const EXT = join(RAIZ, "extensions", "mw-certidoes");
const TMP = mkdtempSync(join(tmpdir(), "mw-certidoes-e2e-"));
const SAIDA = process.env.MW_E2E_SAIDA || join(TMP, "capturas");
mkdirSync(SAIDA, { recursive: true });
const DIST = join(TMP, "dist");
const CNPJ = "62308511000122";
const CNPJ_F = "62.308.511/0001-22";
const OUTRO_F = "11.222.333/0001-81";
const PORTA = 4173;
const CENTRAL = `http://localhost:${PORTA}`;

let falhas = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✔" : "✘"} ${msg}`); if (!cond) falhas++; };
const etapa = (t) => console.log(`\n— ${t}`);

// ---------- build da Central ----------
if (!process.env.MW_E2E_SEM_BUILD) {
  etapa("Compilando a Central (vite build)");
  const r = spawnSync("npx", ["vite", "build", "--outDir", DIST, "--emptyOutDir"], {
    cwd: RAIZ, stdio: ["ignore", "ignore", "inherit"], shell: process.platform === "win32",
    env: { ...process.env, VITE_APPWRITE_PROJECT_ID: "e2e", VITE_APPWRITE_DATABASE_ID: "e2e", VITE_MW_SUPABASE_URL: "https://supabase.e2e.test" },
  });
  if (r.status !== 0) throw new Error("vite build falhou");
} else cpSync(join(RAIZ, "dist"), DIST, { recursive: true });

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".zip": "application/zip" };
const servidor = createServer((req, res) => {
  const caminho = decodeURIComponent(new URL(req.url, CENTRAL).pathname);
  let arq = join(DIST, caminho);
  if (!caminho.includes("..") && existsSync(arq) && !arq.endsWith("/") && extname(arq)) {
    res.writeHead(200, { "Content-Type": MIME[extname(arq)] || "application/octet-stream" });
    return res.end(readFileSync(arq));
  }
  arq = join(DIST, "index.html");
  res.writeHead(200, { "Content-Type": MIME[".html"] });
  res.end(readFileSync(arq));
}).listen(PORTA);

// ---------- extensão de teste ----------
const extTeste = join(TMP, "ext");
cpSync(EXT, extTeste, { recursive: true, filter: (p) => !p.includes(join("mw-certidoes", "test")) });
const man = JSON.parse(readFileSync(join(extTeste, "manifest.json"), "utf8"));
man.permissions = [...man.permissions, "debugger"]; // em produção é opcional e pedida no primeiro uso
man.optional_permissions = [];
writeFileSync(join(extTeste, "manifest.json"), JSON.stringify(man, null, 2));

// ---------- PDFs e páginas de teste dos portais ----------
async function pdfCom(linhas) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  linhas.forEach((l, i) => page.drawText(l, { x: 50, y: 780 - i * 22, size: 13, font }));
  return Buffer.from(await doc.save());
}
const html = (corpo, titulo = "Portal") => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title></head><body style="font-family:sans-serif">${corpo}</body></html>`;
const captchaFalso = `<label style="display:inline-block;border:1px solid #999;padding:8px;margin:8px 0"><input type="checkbox" id="captcha"> Não sou um robô (CAPTCHA de teste resolvido pelo usuário)</label>`;

const PAGINAS = {
  "solucoes.receita.fazenda.gov.br": async (url) => {
    if (/cnpjreva_solicitacao/i.test(url.pathname)) return html(`<h2>Emissão de Comprovante de Inscrição e de Situação Cadastral</h2>
      <form action="cnpjreva_comprovante.asp" method="get" onsubmit="if(!captcha.checked){alert('Resolva o CAPTCHA');return false}">
      <label>CNPJ: <input type="text" name="cnpj" maxlength="18" size="20"></label><br>${captchaFalso}<br><button type="submit">Consultar</button></form>`, "Receita Federal");
    if (/cnpjreva_comprovante/i.test(url.pathname)) {
      const c = (url.searchParams.get("cnpj") || "").replace(/\D/g, "").replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
      return html(`<table border="1" cellpadding="6" style="width:100%"><tr><td><b>REPÚBLICA FEDERATIVA DO BRASIL</b><br>CADASTRO NACIONAL DA PESSOA JURÍDICA</td></tr>
        <tr><td><b>COMPROVANTE DE INSCRIÇÃO E DE SITUAÇÃO CADASTRAL</b></td></tr><tr><td>NÚMERO DE INSCRIÇÃO<br><b>${c}</b> MATRIZ</td></tr>
        <tr><td>NOME EMPRESARIAL<br><b>EMPRESA TESTE E2E LTDA</b></td></tr><tr><td>SITUAÇÃO CADASTRAL<br><b>ATIVA</b></td></tr></table>
        <p class="noprint"><button onclick="window.print()">Imprimir</button></p><style>@media print{.noprint{display:none}}</style>`, "Comprovante");
    }
  },
  "servicos.receitafederal.gov.br": async (url) => {
    if (url.pathname.startsWith("/servico/certidoes/api/pdf")) return { pdf: await pdfCom(["MINISTERIO DA FAZENDA", "CERTIDAO NEGATIVA DE DEBITOS RELATIVOS AOS TRIBUTOS FEDERAIS", "E A DIVIDA ATIVA DA UNIAO", `CNPJ: ${url.searchParams.get("cnpj")}`, "Emitida em 15/12/2026. Valida ate 13/06/2027."]) };
    return html(`<h2>Certidões — Receita Federal / PGFN</h2><div id="app">
      <label>CNPJ <input type="text" formcontrolname="niContribuinte" maxlength="18" id="ni"></label><br>${captchaFalso}<br>
      <button id="emitir">Emitir certidão</button><p id="msg"></p></div>
      <script>
      document.getElementById('emitir').onclick = async () => {
        if (!captcha.checked) { msg.textContent = 'Resolva o CAPTCHA'; return; }
        const r = await fetch('/servico/certidoes/api/pdf?cnpj=' + encodeURIComponent(ni.value));
        const blob = new Blob([await r.arrayBuffer()], { type: 'application/pdf' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Certidao.pdf'; a.click();
        msg.textContent = 'Certidão emitida.';
      };</script>`, "Certidões RFB");
  },
  "cndt-certidao.tst.jus.br": async (url) => {
    // O TST entrega o PDF como download do servidor (fora do alcance da extensão): o usuário importa o arquivo no painel.
    if (/gerarCertidao/.test(url.pathname)) return html(`<h2>Certidão emitida</h2><p>O download do arquivo certidao.pdf foi iniciado.</p>`, "CNDT");
    return html(`<h2>CNDT — Emitir Certidão</h2><form id="gerarCertidaoForm" action="/gerarCertidao.faces" method="get">
      <label>CNPJ: <input type="text" id="gerarCertidaoForm:cpfCnpj" name="gerarCertidaoForm:cpfCnpj" maxlength="18"></label><br>${captchaFalso}<br>
      <button type="submit">Emitir Certidão</button></form>`, "CNDT");
  },
  "consulta-crf.caixa.gov.br": async (url) => {
    if (/consultaEmpregador/.test(url.pathname)) return html(`<h2>Consulta Regularidade do Empregador</h2><form action="crf.jsf" method="get" id="mainForm">
      <label>Inscrição: <input type="text" id="mainForm:txtInscricao1" name="inscricao" maxlength="18"></label><br>${captchaFalso}<br><button type="submit">Consultar</button></form>`, "Caixa");
    if (/crf\.jsf/.test(url.pathname)) return html(`<h3>CAIXA ECONÔMICA FEDERAL</h3><h2>Certificado de Regularidade do FGTS - CRF</h2>
      <p>Inscrição: <b>${url.searchParams.get("inscricao")}</b></p><p>Razão Social: EMPRESA TESTE E2E LTDA</p><p>Validade: 15/12/2026 a 13/01/2027</p>
      <p>Certificação Número: 2026121500000000000000</p><button onclick="print()" class="np">Imprimir</button>`, "CRF");
  },
};

// ---------- serviços simulados da Central ----------
let supabase = "fora";
const persistidos = [];
const arquivos = new Map();
const CATALOGO = [
  { id: "cartao_cnpj", nome: "Cartão CNPJ", orgao: "Receita Federal", categoria: "Cadastral", escopo: "federal", modo: "manual", urlManual: "https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp", implantado: true },
  { id: "federal", nome: "Certidão Federal (Tributos Federais e Dívida Ativa da União)", orgao: "Receita Federal / PGFN", categoria: "Fiscal", escopo: "federal", modo: "manual", urlManual: "https://servicos.receitafederal.gov.br/servico/certidoes/", validadeDias: 180, implantado: true },
  { id: "cndt", nome: "Certidão Negativa de Débitos Trabalhistas (CNDT)", orgao: "Tribunal Superior do Trabalho", categoria: "Trabalhista", escopo: "federal", modo: "manual", urlManual: "https://cndt-certidao.tst.jus.br/", validadeDias: 180, implantado: true },
  { id: "fgts", nome: "Certificado de Regularidade do FGTS (CRF)", orgao: "Caixa Econômica Federal", categoria: "Trabalhista", escopo: "federal", modo: "manual", urlManual: "https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf", validadeDias: 30, implantado: true },
  { id: "tcu", nome: "Certidão Consolidada de Pessoa Jurídica", orgao: "TCU", categoria: "Integridade", escopo: "federal", modo: "automatico", urlManual: "https://certidoes-apf.apps.tcu.gov.br/", implantado: true },
];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

function multipart(buf, contentType) {
  const fronteira = "--" + /boundary=(.+)$/.exec(contentType)[1];
  const partes = {};
  let i = buf.indexOf(fronteira);
  while (i >= 0) {
    const fim = buf.indexOf(fronteira, i + fronteira.length);
    if (fim < 0) break;
    const parte = buf.subarray(i + fronteira.length + 2, fim - 2);
    const sep = parte.indexOf("\r\n\r\n");
    const cab = parte.subarray(0, sep).toString();
    const nome = /name="([^"]+)"/.exec(cab)?.[1];
    if (nome) partes[nome] = parte.subarray(sep + 4);
    i = fim;
  }
  return partes;
}

async function configurarRotas(ctx) {
  await ctx.route("https://cloud.appwrite.io/**", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith("/account/jwts")) return json(route, { jwt: "jwt-e2e" });
    if (u.pathname.endsWith("/account")) return json(route, { $id: "u-e2e", email: "e2e@mwtech.test", name: "Teste E2E", prefs: {}, labels: [], status: true });
    return json(route, { total: 0, rows: [], documents: [] });
  });
  await ctx.route(`${CENTRAL}/api/**`, async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname !== "/api/certificates") return json(route, {});
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.action === "company") return json(route, { company: { cnpj: CNPJ, razaoSocial: "EMPRESA TESTE E2E LTDA", nomeFantasia: "", municipio: "TERESINA", uf: "PI", codigoIbge: "2211001", situacaoCadastral: "ATIVA", dataSituacaoCadastral: "", naturezaJuridica: "", porte: "", simples: null, inscricoesEstaduais: [], fonte: "teste", consultadoEm: new Date().toISOString() }, catalog: CATALOGO, requestId: "req-e2e" });
    if (body.action === "emit") {
      const pdf = await pdfCom(["TRIBUNAL DE CONTAS DA UNIAO", "CERTIDAO CONSOLIDADA PESSOA JURIDICA", `CNPJ: ${CNPJ_F}`, "Nada consta (teste)"]);
      const { createHash } = await import("node:crypto");
      return json(route, { requestId: "emit-e2e", company: null, results: [{ tipo: "tcu", status: "negativa", detalhe: "Nada consta (conector TCU de teste).", pdf: pdf.toString("base64"), sha256: createHash("sha256").update(pdf).digest("hex"), emissao: new Date().toISOString() }] });
    }
    return json(route, {});
  });
  await ctx.route("https://supabase.e2e.test/**", async (route) => {
    if (supabase === "fora") return route.abort("connectionfailed");
    const req = route.request();
    const u = new URL(req.url());
    if (u.pathname.startsWith("/storage/")) return route.fulfill({ status: 200, contentType: "application/pdf", body: arquivos.get(u.pathname) });
    const tipo = req.headers()["content-type"] || "";
    if (tipo.startsWith("multipart/")) {
      const partes = multipart(req.postDataBuffer(), tipo);
      const meta = JSON.parse(partes.meta.toString());
      const path = `/storage/${meta.cnpj}/${meta.tipo}-${persistidos.length + 1}.pdf`;
      arquivos.set(path, partes.file);
      persistidos.push({ meta, file: partes.file });
      return json(route, { document: { id: "d" + persistidos.length, cnpj: meta.cnpj, tipo: meta.tipo, nome: meta.nome, orgao: meta.orgao, situacao: meta.situacao, arquivo_path: path, sha256: meta.sha256, origem: meta.origem, detalhe: meta.detalhe, emissao: meta.emissao, validade: meta.validade, updated_at: new Date().toISOString() } });
    }
    const body = JSON.parse(req.postData() || "{}");
    if (body.action === "overview") return json(route, { companies: [], documents: [], notifications: [] });
    if (body.action === "company") return json(route, { documents: persistidos.map((p, i) => ({ id: "d" + (i + 1), cnpj: p.meta.cnpj, tipo: p.meta.tipo, nome: p.meta.nome, orgao: p.meta.orgao, situacao: p.meta.situacao, arquivo_path: `/storage/${p.meta.cnpj}/${p.meta.tipo}-${i + 1}.pdf`, sha256: p.meta.sha256, emissao: p.meta.emissao, validade: p.meta.validade, detalhe: p.meta.detalhe })), versions: [] });
    if (body.action === "pdf_url") return json(route, { url: "https://supabase.e2e.test" + body.path });
    return json(route, {});
  });
  for (const host of Object.keys(PAGINAS)) {
    await ctx.route(`https://${host}/**`, async (route) => {
      const u = new URL(route.request().url());
      const r = await PAGINAS[host](u);
      if (!r) return route.fulfill({ status: 404, body: "não encontrado" });
      if (typeof r === "string") return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: r });
      return route.fulfill({ status: 200, contentType: "application/pdf", headers: r.download ? { "Content-Disposition": `attachment; filename="${r.download}"` } : {}, body: r.pdf });
    });
  }
}

// ---------- utilidades ----------
async function textoDoPdf(buf) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  let t = "";
  for (let i = 1; i <= doc.numPages; i++) t += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ") + "\n";
  return t;
}
const linha = (page, nome) => page.locator("tbody tr", { hasText: nome }).first();
const painel = (portal) => portal.frameLocator("#mw-certidoes-painel");
async function abrirPortal(ctx, central, nome) {
  const [portal] = await Promise.all([ctx.waitForEvent("page"), linha(central, nome).getByRole("button", { name: "Emitir com a extensão" }).click()]);
  await portal.waitForLoadState("domcontentloaded");
  return portal;
}
const dialogo = (page) => page.getByRole("dialog", { name: "Arquivar PDF oficial" });
async function consultar(page) {
  await page.goto(`${CENTRAL}/certidoes`);
  await page.getByTestId("extensao-status").filter({ hasText: "conectada" }).waitFor({ timeout: 20000 });
  await page.getByPlaceholder("00.000.000/0000-00").fill(CNPJ);
  await page.getByRole("button", { name: "Consultar" }).first().click();
  await linha(page, "Cartão CNPJ").waitFor({ timeout: 20000 });
}

// ---------- execução ----------
const ctx = await chromium.launchPersistentContext(join(TMP, "perfil"), {
  headless: false, acceptDownloads: true, viewport: { width: 1360, height: 900 },
  args: [`--disable-extensions-except=${extTeste}`, `--load-extension=${extTeste}`, "--no-first-run"],
});
try {
  await configurarRotas(ctx);
  const central = ctx.pages()[0] || await ctx.newPage();
  central.on("pageerror", (e) => console.log("  [erro na Central]", e.message));

  etapa("Detecção da extensão e consulta do CNPJ (Supabase fora do ar)");
  await consultar(central);
  ok(await central.getByTestId("extensao-status").innerText().then((t) => t.includes("conectada (v1.0.0)")), "Central detecta a extensão MW Certidões v1.0.0");
  ok(await linha(central, "Certidão Consolidada").getByRole("button", { name: "Emitir" }).isVisible(), "TCU continua com emissão automática (conector preservado)");

  etapa("Portal visitado fora de uma solicitação: a extensão não age");
  const avulsa = await ctx.newPage();
  await avulsa.goto("https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp");
  await avulsa.waitForTimeout(1500);
  ok(await avulsa.locator("#mw-certidoes-painel").count() === 0 && (await avulsa.inputValue('input[name="cnpj"]')) === "", "sem painel e sem preenchimento numa visita comum ao portal");
  await avulsa.close();

  etapa("Cartão CNPJ — impressão oficial");
  let portal = await abrirPortal(ctx, central, "Cartão CNPJ");
  await portal.waitForFunction(() => document.querySelector('input[name="cnpj"]')?.value, null, { timeout: 15000 });
  ok(await portal.inputValue('input[name="cnpj"]') === CNPJ_F, `CNPJ preenchido automaticamente (${CNPJ_F})`);
  ok(await portal.locator("#mw-certidoes-painel").isVisible(), "painel da solicitação exibido no portal");
  await portal.screenshot({ path: join(SAIDA, "1-portal-cartao-cnpj-preenchido.png") });
  ok(await linha(central, "Cartão CNPJ").innerText().then((t) => /CNPJ 62\.308\.511\/0001-22 preenchido/.test(t)), "Central acompanha a solicitação (CNPJ preenchido)");
  await portal.check("#captcha"); // o usuário resolve o CAPTCHA
  await Promise.all([portal.waitForURL(/comprovante/), portal.click("button:has-text(\"Consultar\")")]);
  const botaoImpressao = painel(portal).getByRole("button", { name: "Enviar impressão oficial" });
  await botaoImpressao.waitFor({ state: "visible" });
  await portal.waitForFunction(() => true);
  await painel(portal).getByText("Documento do CNPJ conferido nesta página.").waitFor({ timeout: 10000 });
  await portal.screenshot({ path: join(SAIDA, "2-portal-cartao-cnpj-comprovante.png") });
  await botaoImpressao.click();
  await central.bringToFront();
  await dialogo(central).waitFor({ timeout: 20000 });
  const verif = await central.getByTestId("verificacao-cnpj").innerText();
  ok(/CNPJ 62\.308\.511\/0001-22 encontrado no documento/.test(verif), `CNPJ conferido no PDF recebido: "${verif}"`);
  await central.screenshot({ path: join(SAIDA, "3-central-documento-recebido.png") });
  await dialogo(central).getByRole("button", { name: "Arquivar", exact: true }).click();
  await dialogo(central).getByRole("alert").waitFor();
  ok(/continua guardado neste navegador/.test(await dialogo(central).getByRole("alert").innerText()), "com o Supabase fora do ar, o arquivamento falha mas o documento fica guardado localmente");
  await dialogo(central).getByRole("button", { name: "Arquivar depois" }).click();
  await painel(portal).locator("#status", { hasText: "Entregue à Central" }).waitFor({ timeout: 10000 });
  ok(true, "painel do portal mostra “Entregue à Central”");

  etapa("Visualização e download sem Supabase");
  const locais = central.getByTestId("recebidos-locais");
  await locais.getByText("Cartão CNPJ").waitFor();
  ok(await locais.getByText("Arquivamento pendente").count() === 1, "lista “Recebidos neste navegador” com o Cartão CNPJ pendente de arquivamento");
  await linha(central, "Cartão CNPJ").getByRole("button", { name: "Visualizar Cartão CNPJ" }).click();
  const visor = central.getByRole("dialog", { name: "Cartão CNPJ" });
  await visor.waitFor();
  ok((await visor.locator("iframe").getAttribute("src")).startsWith("blob:"), "visualizador abre o PDF dentro do sistema");
  const [dl] = await Promise.all([central.waitForEvent("download"), visor.getByRole("link", { name: "Download" }).click()]);
  const pdfCartao = readFileSync(await dl.path());
  writeFileSync(join(SAIDA, "cartao-cnpj-capturado.pdf"), pdfCartao);
  const textoCartao = await textoDoPdf(pdfCartao);
  ok(pdfCartao.subarray(0, 5).toString() === "%PDF-" && /COMPROVANTE DE INSCRIÇÃO E DE SITUAÇÃO CADASTRAL/.test(textoCartao) && textoCartao.includes(CNPJ_F), "download entrega a impressão oficial com título e CNPJ");
  ok(!/MW Certidões|Enviar impressão oficial|Imprimir/.test(textoCartao), "a impressão não contém o painel da extensão nem o botão Imprimir (CSS de impressão do portal)");
  await visor.getByRole("button", { name: "Fechar" }).click();

  etapa("Certidão Federal — PDF entregue pelo portal");
  portal = await abrirPortal(ctx, central, "Certidão Federal");
  await portal.waitForFunction(() => document.querySelector("#ni")?.value, null, { timeout: 15000 });
  ok(await portal.inputValue("#ni") === CNPJ_F, "CNPJ preenchido no formulário Angular (formcontrolname)");
  await portal.check("#captcha");
  await portal.click("#emitir");
  await central.bringToFront();
  await dialogo(central).waitFor({ timeout: 20000 });
  ok(/encontrado no documento/.test(await central.getByTestId("verificacao-cnpj").innerText()), "PDF da Certidão Federal recebido e CNPJ conferido");
  await dialogo(central).getByRole("button", { name: "Arquivar depois" }).click();

  etapa("Documento de outro CNPJ é recusado");
  portal = await abrirPortal(ctx, central, "Certidão Federal");
  await portal.waitForFunction(() => document.querySelector("#ni")?.value, null, { timeout: 15000 });
  await portal.fill("#ni", OUTRO_F); // o usuário digita outro CNPJ no portal
  await portal.check("#captcha");
  await portal.click("#emitir");
  await central.bringToFront();
  await central.getByText(/documento recusado — O documento é do CNPJ 11\.222\.333\/0001-81/).waitFor({ timeout: 20000 });
  ok(true, "Central recusa o PDF de outro CNPJ");
  ok(await locais.getByText("Certidão Federal").count() === 1, "o documento recusado não é guardado");
  await painel(portal).locator("#status", { hasText: "Erro" }).waitFor({ timeout: 10000 });
  ok(true, "painel do portal informa a recusa");
  await portal.close();

  etapa("CNDT — download pelo servidor + importação no painel");
  portal = await abrirPortal(ctx, central, "CNDT");
  await portal.waitForFunction(() => document.getElementById("gerarCertidaoForm:cpfCnpj")?.value, null, { timeout: 15000 });
  ok(await portal.inputValue('[id="gerarCertidaoForm:cpfCnpj"]') === CNPJ_F, "CNPJ preenchido no formulário JSF do TST");
  await portal.check("#captcha");
  await Promise.all([portal.waitForURL(/gerarCertidao/), portal.click("button:has-text(\"Emitir Certidão\")")]);
  // Arquivo que o portal baixou para a pasta Downloads do usuário:
  const caminhoCndt = join(TMP, "certidao.pdf");
  writeFileSync(caminhoCndt, await pdfCom(["PODER JUDICIARIO - JUSTICA DO TRABALHO", "CERTIDAO NEGATIVA DE DEBITOS TRABALHISTAS", "Nome: EMPRESA TESTE E2E LTDA", `CNPJ: ${CNPJ_F}`, "Certidao no 123456/2026 - Validade: 13/06/2027"]));
  await painel(portal).locator("#arquivo").setInputFiles(caminhoCndt); // equivalente a arrastar o arquivo baixado para o painel
  await central.bringToFront();
  await dialogo(central).waitFor({ timeout: 20000 });
  ok(/encontrado no documento/.test(await central.getByTestId("verificacao-cnpj").innerText()), "PDF da CNDT importado pelo painel e CNPJ conferido");
  await dialogo(central).getByRole("button", { name: "Arquivar depois" }).click();

  etapa("Controle individual: cancelamento");
  portal = await abrirPortal(ctx, central, "Certificado de Regularidade do FGTS");
  await portal.waitForFunction(() => document.getElementById("mainForm:txtInscricao1")?.value, null, { timeout: 15000 });
  await linha(central, "Certificado de Regularidade do FGTS").getByRole("button", { name: "Cancelar" }).click();
  await painel(portal).locator("#status", { hasText: "Cancelada" }).waitFor({ timeout: 10000 });
  await portal.reload();
  await portal.waitForTimeout(1500);
  ok(await portal.locator("#mw-certidoes-painel").count() === 0 && (await portal.inputValue('[id="mainForm:txtInscricao1"]')) === "", "depois de cancelada, a extensão deixa de agir nesta aba");
  ok(true, "cancelar na Central encerra só esta solicitação (painel do portal: Cancelada)");
  ok(await linha(central, "Certificado de Regularidade do FGTS").getByRole("button", { name: "Emitir com a extensão" }).isVisible(), "a linha volta a oferecer nova emissão");
  await portal.close();

  etapa("CRF FGTS — Central fechada durante a emissão (entrega posterior)");
  portal = await abrirPortal(ctx, central, "Certificado de Regularidade do FGTS");
  await portal.waitForFunction(() => document.getElementById("mainForm:txtInscricao1")?.value, null, { timeout: 15000 });
  await central.close();
  await portal.check("#captcha");
  await Promise.all([portal.waitForURL(/crf\.jsf/), portal.click("button:has-text(\"Consultar\")")]);
  await painel(portal).getByText("Documento do CNPJ conferido nesta página.").waitFor({ timeout: 10000 });
  await painel(portal).getByRole("button", { name: "Enviar impressão oficial" }).click();
  await painel(portal).getByText(/Abra a Central de Certidões para recebê-lo|Documento capturado/).first().waitFor({ timeout: 15000 });
  ok(true, "com a Central fechada, o documento fica guardado na extensão");
  const central2 = await ctx.newPage();
  await central2.goto(`${CENTRAL}/certidoes`);
  const aviso = central2.getByRole("status").filter({ hasText: "recebido pela extensão" });
  await aviso.waitFor({ timeout: 20000 });
  ok(/Certificado de Regularidade do FGTS \(CRF\) do CNPJ 62\.308\.511\/0001-22/.test(await aviso.innerText()), "ao reabrir a Central, o CRF FGTS é entregue e guardado (aviso com a empresa)");
  await aviso.getByRole("button", { name: "Abrir empresa" }).click();
  const crfLocal = central2.getByTestId("recebidos-locais").locator("li", { hasText: "Certificado de Regularidade do FGTS" });
  await crfLocal.waitFor({ timeout: 20000 });
  ok(/Título do documento e CNPJ conferidos|encontrado no documento/.test(await crfLocal.innerText()), "CRF FGTS listado com o CNPJ conferido e arquivamento pendente");
  await painel(portal).locator("#status", { hasText: "Entregue à Central" }).waitFor({ timeout: 10000 });
  ok(true, "painel do portal confirma a entrega");

  etapa("Recarregar a Central com o Supabase ainda fora do ar");
  await consultar(central2);
  const locais2 = central2.getByTestId("recebidos-locais");
  await locais2.waitFor();
  ok(await locais2.locator("li").count() === 4, "4 documentos (Cartão CNPJ, Federal, CNDT, CRF FGTS) continuam disponíveis neste navegador");
  for (const nome of ["Cartão CNPJ", "Certidão Federal (Tributos Federais e Dívida Ativa da União)", "Certidão Negativa de Débitos Trabalhistas (CNDT)", "Certificado de Regularidade do FGTS (CRF)"]) {
    ok(await linha(central2, nome).getByRole("button", { name: `Visualizar ${nome}` }).isEnabled(), `tabela permite visualizar ${nome} sem Supabase`);
  }
  await central2.screenshot({ path: join(SAIDA, "4-central-recebidos-sem-supabase.png"), fullPage: true });

  etapa("Supabase de volta: arquivamento do documento guardado localmente");
  supabase = "ok";
  await consultar(central2);
  await central2.getByTestId("recebidos-locais").locator("li", { hasText: "Cartão CNPJ" }).getByRole("button", { name: "Arquivar" }).click();
  await dialogo(central2).waitFor();
  await dialogo(central2).getByRole("button", { name: "Arquivar", exact: true }).click();
  await dialogo(central2).waitFor({ state: "detached", timeout: 20000 });
  const enviado = persistidos.find((p) => p.meta.tipo === "cartao_cnpj");
  const { createHash } = await import("node:crypto");
  ok(Boolean(enviado) && enviado.meta.cnpj === CNPJ && enviado.meta.origem === "assistida" && createHash("sha256").update(enviado.file).digest("hex") === enviado.meta.sha256 && enviado.file.equals(pdfCartao), "Supabase recebe o mesmo PDF (SHA-256 idêntico), com CNPJ e origem “assistida”");
  ok(/extensão MW Certidões/.test(enviado?.meta.detalhe || ""), `histórico registra a origem: "${enviado?.meta.detalhe}"`);
  await central2.getByTestId("recebidos-locais").locator("li", { hasText: "Cartão CNPJ" }).getByText("Arquivado no Supabase").waitFor({ timeout: 10000 });
  ok(true, "cópia local marcada como arquivada no Supabase");

  etapa("Envio manual de PDF com verificação de CNPJ");
  await linha(central2, "Cartão CNPJ").getByRole("button", { name: "Enviar PDF de Cartão CNPJ" }).click();
  await dialogo(central2).waitFor();
  const entrada = dialogo(central2).locator('input[type="file"]');
  const outro = join(TMP, "outro.pdf");
  writeFileSync(outro, await pdfCom(["COMPROVANTE DE INSCRICAO E DE SITUACAO CADASTRAL", `CNPJ: ${OUTRO_F}`]));
  await entrada.setInputFiles(outro);
  await central2.getByTestId("verificacao-cnpj").filter({ hasText: "11.222.333/0001-81" }).waitFor({ timeout: 10000 });
  ok(await dialogo(central2).getByRole("button", { name: "Arquivar", exact: true }).isDisabled(), "envio manual de PDF de outro CNPJ é bloqueado");
  const certo = join(TMP, "certo.pdf");
  writeFileSync(certo, await pdfCom(["COMPROVANTE DE INSCRICAO E DE SITUACAO CADASTRAL", `NUMERO DE INSCRICAO ${CNPJ_F}`]));
  await entrada.setInputFiles(certo);
  await central2.getByTestId("verificacao-cnpj").filter({ hasText: "encontrado no documento" }).waitFor({ timeout: 10000 });
  ok(await dialogo(central2).getByRole("button", { name: "Arquivar", exact: true }).isEnabled(), "envio manual do PDF do CNPJ correto é liberado");
  await dialogo(central2).getByRole("button", { name: "Cancelar" }).click();

  etapa("Conector automático TCU");
  await linha(central2, "Certidão Consolidada").getByRole("button", { name: "Emitir" }).click();
  await linha(central2, "Certidão Consolidada").getByText("Negativa").waitFor({ timeout: 15000 });
  for (let i = 0; i < 40 && !persistidos.some((p) => p.meta.tipo === "tcu"); i++) await central2.waitForTimeout(250);
  ok(persistidos.some((p) => p.meta.tipo === "tcu" && p.meta.origem === "automatica"), "emissão automática do TCU segue funcionando e arquivando");
} catch (e) {
  falhas++;
  console.error("✘ Erro:", e.message.split("\n").slice(0, 6).join("\n"));
  for (const [i, p] of ctx.pages().entries()) await p.screenshot({ path: join(SAIDA, `erro-${i}.png`) }).catch(() => {});
} finally {
  await ctx.close();
  servidor.close();
  if (!process.env.MW_E2E_SAIDA) rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${falhas ? `FALHOU: ${falhas} verificação(ões)` : "TODOS OS TESTES PASSARAM"} — capturas em ${SAIDA}`);
process.exit(falhas ? 1 : 0);
