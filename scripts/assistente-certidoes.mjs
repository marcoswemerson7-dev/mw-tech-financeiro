#!/usr/bin/env node
// Assistente de Emissão de Certidões — MW TECH CONTROL
//
// Roda no SEU computador. A Central de Certidões (navegador) pede uma emissão; o assistente:
//   1. abre o portal oficial num Chrome/Chromium VISÍVEL;
//   2. preenche o CNPJ automaticamente assim que o campo aparece;
//   3. espera VOCÊ resolver o CAPTCHA / login gov.br e clicar em emitir;
//   4. captura o PDF oficial que o portal entregar (download ou aba com PDF);
//      no Cartão CNPJ (que não tem PDF, só o botão "Imprimir" da Receita), intercepta essa
//      impressão oficial e salva o comprovante exatamente como a Receita o imprime;
//   5. devolve o PDF para a Central, que o arquiva no Supabase com SHA-256 e histórico.
// Nenhum CAPTCHA, login ou certificado digital é contornado: quem resolve é você.
//
// Uso:  npm install && npx playwright install chromium   (uma vez)
//       npm run certidoes:assistente
// No Windows: scripts\windows\instalar-assistente.cmd instala tudo e cria o atalho na área de trabalho.
// Escuta somente em 127.0.0.1:47321 e só aceita pedidos das origens do MW TECH CONTROL.

import http from "node:http";

const VERSION = "1.1.0";
const PORT = 47321;
const TIMEOUT_MS = Number(process.env.MW_ASSIST_TIMEOUT_MS || 10 * 60 * 1000);
const HEADLESS = process.env.MW_ASSIST_HEADLESS === "1"; // somente para testes automatizados
const ALLOWED_ORIGINS = [
  /^https:\/\/mw-tech-financeiro\.vercel\.app$/,
  /^https:\/\/control\.mwtechsistemas\.com\.br$/,
  /^https:\/\/mw-tech-financeiro-[a-z0-9-]+\.vercel\.app$/,
  /^http:\/\/localhost:\d+$/,
  /^http:\/\/127\.0\.0\.1:\d+$/,
];

// Somente portais oficiais conhecidos (a Central não pode mandar abrir outra URL).
const CNPJ_FIELDS = ['input[formcontrolname="niContribuinte"]', "input#Cnpj", 'input[name="cnpj" i]', 'input[id*="cnpj" i]', 'input[name*="cnpj" i]', 'input[placeholder*="CNPJ" i]', 'input[formcontrolname*="cnpj" i]'];
const PORTAIS = {
  federal: { nome: "Certidão Federal (RFB/PGFN)", url: "https://servicos.receitafederal.gov.br/servico/certidoes/#/home/cnpj" },
  // O Cartão CNPJ não é entregue em PDF: o comprovante é uma página com botão "Imprimir" (window.print).
  // printCapture: a impressão oficial é interceptada e salva em PDF, somente se a página for o comprovante deste CNPJ.
  cartao_cnpj: {
    nome: "Cartão CNPJ", url: "https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp", fields: ['input[name="cnpj"]', 'input[type="text"]'],
    printCapture: { hosts: [/(^|\.)receita\.fazenda\.gov\.br$/], marker: /COMPROVANTE\s+DE\s+INSCRI[CÇ][AÃ]O\s+E\s+DE\s+SITUA[CÇ][AÃ]O\s+CADASTRAL/i },
  },
  cndt: { nome: "CNDT", url: "https://cndt-certidao.tst.jus.br/inicio.faces" },
  fgts: { nome: "CRF FGTS", url: "https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf" },
  simples: { nome: "Simples Nacional", url: "https://consopt.www8.receita.fazenda.gov.br/consultaoptantes" },
  cgu: { nome: "Certidão Correcional CGU", url: "https://certidoes.cgu.gov.br/" },
  sefaz_pi: { nome: "SEFAZ-PI", url: "https://portal.sefaz.pi.gov.br/" },
  divida_ativa_pi: { nome: "Dívida Ativa PI", url: "https://portal.sefaz.pi.gov.br/" },
  falencia_tjpi: { nome: "TJPI", url: "https://www.tjpi.jus.br/" },
  tcepi_inidoneidade: { nome: "TCE-PI", url: "https://www.tcepi.tc.br/" },
  tcepi_cnd: { nome: "TCE-PI CND", url: "https://www.tcepi.tc.br/" },
  sicaf: { nome: "SICAF", url: "https://www3.comprasnet.gov.br/sicaf-web/index.jsf" },
  junta: { nome: "JUCEPI", url: "https://www.jucepi.pi.gov.br/" },
};

let playwright;
try { playwright = await import("playwright"); }
catch { console.error("Instale o Playwright: npm i -D playwright && npx playwright install chromium"); process.exit(1); }

let browser = null;
async function getBrowser() {
  if (browser?.isConnected()) return browser;
  try { browser = await playwright.chromium.launch({ headless: HEADLESS, channel: "chrome" }); }
  catch { browser = await playwright.chromium.launch({ headless: HEADLESS }); }
  return browser;
}

// O Chromium visível não gera PDF (page.pdf só funciona sem janela). Para salvar a impressão oficial,
// o DOM já renderizado do comprovante é reproduzido num Chromium invisível, no mesmo endereço e com os
// mesmos cookies, com JavaScript desligado (nada é reenviado ao portal), e impresso com o CSS de impressão da Receita.
let printBrowser = null;
async function printToPdf(frame, context) {
  if (!printBrowser?.isConnected()) {
    try { printBrowser = await playwright.chromium.launch({ headless: true, channel: "chromium" }); }
    catch { printBrowser = await playwright.chromium.launch({ headless: true }); }
  }
  const url = frame.url();
  const html = await frame.content();
  const ctx = await printBrowser.newContext({ storageState: await context.storageState(), javaScriptEnabled: false, locale: "pt-BR" });
  try {
    const page = await ctx.newPage();
    let served = false;
    await page.route((u) => !served && u.href === url, (route) => { served = true; return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }); });
    await page.goto(url, { waitUntil: "load", timeout: 30000 });
    await page.emulateMedia({ media: "print" });
    return await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally { await ctx.close().catch(() => {}); }
}

const isPdf = (buf) => buf && buf.length > 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-";
const maskCnpj = (d) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

let busy = false;

async function emitir(tipo, cnpj) {
  const portal = PORTAIS[tipo];
  if (!portal) throw Object.assign(new Error("Portal não suportado pelo assistente."), { status: 400 });
  const b = await getBrowser();
  const context = await b.newContext({ acceptDownloads: true, locale: "pt-BR", viewport: { width: 1280, height: 860 } });

  return await new Promise((resolve, reject) => { (async () => {
    let done = false;
    const finish = async (err, result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(filler);
      if (err) reject(err); else resolve(result);
      setTimeout(() => context.close().catch(() => {}), err ? 0 : 6000);
    };
    const timer = setTimeout(() => finish(Object.assign(new Error(`Tempo esgotado (${Math.round(TIMEOUT_MS / 60000)} min) sem PDF emitido.`), { status: 408 })), TIMEOUT_MS);

    // Captura 1: download de arquivo PDF.
    const watchPage = (page) => {
      page.on("download", async (download) => {
        try {
          const path = await download.path();
          const { readFile } = await import("node:fs/promises");
          const buf = await readFile(path);
          if (isPdf(buf)) finish(null, { pdf: buf, fonte: "download oficial: " + download.suggestedFilename() });
        } catch { /* ignora downloads que não são PDF */ }
      });
      // Captura 2: resposta HTTP com PDF (aba que abre o PDF diretamente).
      page.on("response", async (response) => {
        try {
          const type = response.headers()["content-type"] || "";
          if (!type.includes("application/pdf")) return;
          const buf = await response.body();
          if (isPdf(buf)) finish(null, { pdf: buf, fonte: "PDF oficial de " + new URL(response.url()).hostname });
        } catch { /* corpo indisponível */ }
      });
    };
    context.on("page", watchPage);

    // Captura 3 (Cartão CNPJ): impressão oficial. window.print() é redirecionado para o assistente,
    // que confere se a página é o comprovante da Receita para ESTE CNPJ antes de salvar.
    if (portal.printCapture) {
      const pc = portal.printCapture;
      await context.exposeBinding("__mwCapturarImpressao", async ({ frame }) => {
        try {
          const host = new URL(frame.url()).hostname;
          if (!pc.hosts.some((re) => re.test(host))) return "origem";
          const texto = await frame.evaluate(() => document.body?.innerText || "");
          if (!pc.marker.test(texto)) return "nao_comprovante";
          if (!texto.replace(/\D/g, "").includes(cnpj)) { console.log(`[${tipo}] Comprovante de outro CNPJ: não capturado.`); return "outro_cnpj"; }
          const pdf = await printToPdf(frame, context);
          if (!isPdf(pdf)) return "falha";
          finish(null, { pdf, fonte: "impressão oficial do Cartão CNPJ (" + host + ")" });
          return "ok";
        } catch (e) {
          console.error(`[${tipo}] Falha ao salvar a impressão: ${e.message.split("\n")[0]}`);
          return "falha";
        }
      });
      await context.addInitScript(() => {
        const original = window.print.bind(window);
        window.print = () => {
          // Se não for o comprovante deste CNPJ, a impressão normal do navegador segue.
          window.__mwCapturarImpressao().then((r) => { if (r !== "ok") original(); }, () => original());
        };
      });
    }

    // Preenchimento automático do CNPJ: tenta a cada segundo em todas as páginas/frames.
    const filled = new WeakSet();
    const selectors = [...(portal.fields || []), ...CNPJ_FIELDS];
    const filler = setInterval(async () => {
      for (const page of context.pages()) {
        for (const frame of page.frames()) {
          for (const sel of selectors) {
            try {
              const el = await frame.$(sel);
              if (!el || filled.has(el) || !(await el.isVisible()) || (await el.inputValue())) continue;
              await el.click();
              await el.fill("");
              await el.type(cnpj, { delay: 25 });
              filled.add(el);
              console.log(`[${tipo}] CNPJ preenchido em ${sel}`);
              break;
            } catch { /* elemento mudou durante a navegação */ }
          }
        }
      }
    }, 1000);

    try {
      const page = await context.newPage();
      context.on("close", () => finish(Object.assign(new Error("Navegador fechado antes da emissão."), { status: 499 })));
      page.on("close", () => { if (!context.pages().length) finish(Object.assign(new Error("Janela fechada antes da emissão."), { status: 499 })); });
      await page.goto(portal.url, { waitUntil: "domcontentloaded", timeout: 60000 });
      console.log(`[${tipo}] ${portal.nome} aberto para ${maskCnpj(cnpj)}. Aguardando você concluir a emissão...`);
    } catch (e) {
      finish(Object.assign(new Error("Não foi possível abrir o portal: " + e.message.split("\n")[0]), { status: 502 }));
    }
  })().catch(reject); });
}

function send(res, origin, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
  });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const allowed = ALLOWED_ORIGINS.some((re) => re.test(origin));
  if (req.method === "OPTIONS") {
    if (!allowed) { res.writeHead(403); return res.end(); }
    res.writeHead(204, {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Private-Network": "true",
      "Access-Control-Max-Age": "600",
      Vary: "Origin",
    });
    return res.end();
  }
  if (!allowed) return send(res, "", 403, { error: "Origem não autorizada." });
  if (req.method === "GET" && req.url === "/health") return send(res, origin, 200, { ok: true, version: VERSION, portais: Object.keys(PORTAIS) });
  if (req.method === "POST" && req.url === "/emitir") {
    if (busy) return send(res, origin, 409, { error: "Já existe uma emissão assistida em andamento." });
    let raw = "";
    for await (const chunk of req) { raw += chunk; if (raw.length > 10_000) return send(res, origin, 413, { error: "Pedido inválido." }); }
    let body;
    try { body = JSON.parse(raw); } catch { return send(res, origin, 400, { error: "Pedido inválido." }); }
    const cnpj = String(body.cnpj || "").replace(/\D/g, "");
    if (!/^\d{14}$/.test(cnpj)) return send(res, origin, 400, { error: "CNPJ inválido." });
    busy = true;
    try {
      const { pdf, fonte } = await emitir(String(body.tipo || ""), cnpj);
      console.log(`[${body.tipo}] PDF capturado (${pdf.length} bytes) — ${fonte}`);
      return send(res, origin, 200, { pdf: pdf.toString("base64"), fonte });
    } catch (e) {
      return send(res, origin, e.status || 500, { error: e.message });
    } finally { busy = false; }
  }
  return send(res, origin, 404, { error: "Rota inexistente." });
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`A porta ${PORT} já está em uso: o assistente provavelmente já está aberto em outra janela.`);
  else console.error(e.message);
  process.exit(1);
});

// Fechar a janela/Ctrl+C encerra também os navegadores abertos pelo assistente.
const shutdown = async () => {
  await Promise.allSettled([browser?.close(), printBrowser?.close()]);
  process.exit(0);
};
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(sig, shutdown);

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Assistente de Certidões MW TECH v${VERSION} em http://127.0.0.1:${PORT}`);
  console.log("Abra a Central de Certidões: as linhas com CAPTCHA mostrarão o botão \"Emitir assistido\".");
});
