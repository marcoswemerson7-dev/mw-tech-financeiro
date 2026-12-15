// MW Certidões — service worker.
//
// Cada solicitação da Central de Certidões vira um registro próprio (id aleatório) ligado a:
//   • a aba da Central que pediu (só ela recebe o documento);
//   • a aba do portal oficial aberta pela extensão (só nela a extensão preenche o CNPJ e captura).
// Visitas aos portais fora de uma solicitação não são tocadas. Nenhuma senha, cookie ou credencial
// é lida: a extensão só recebe o PDF do documento e o texto necessário para conferir o CNPJ.
import "./portais.js";

const PORTAIS = globalThis.MW_PORTAIS;
const { cnpjValido, digitos, mascara } = globalThis.MW_UTIL;
const VERSAO = chrome.runtime.getManifest().version;
const ORIGENS_CENTRAL = [
  "https://mw-tech-financeiro.vercel.app",
  "https://control.mwtechsistemas.com.br",
  "http://localhost:4173",
  "http://localhost:5173",
];
const MAX_PDF = 15 * 1024 * 1024;
const EXPIRA_MS = 2 * 60 * 60 * 1000; // solicitação sem documento após 2 h
const GUARDA_DOC_MS = 7 * 24 * 60 * 60 * 1000; // documento não entregue fica guardado por 7 dias
const FINAIS = ["entregue", "cancelada", "expirada", "erro"];

// ---------- estado (chrome.storage.local sobrevive ao descarte do service worker) ----------
const chaveReq = (id) => "req:" + id;
const chaveDoc = (id) => "doc:" + id;

async function lerTudo(prefixo) {
  const tudo = await chrome.storage.local.get(null);
  return Object.entries(tudo).filter(([k]) => k.startsWith(prefixo)).map(([, v]) => v);
}
const lerReq = async (id) => (await chrome.storage.local.get(chaveReq(id)))[chaveReq(id)] || null;
const gravarReq = (req) => chrome.storage.local.set({ [chaveReq(req.id)]: req });
const lerDoc = async (id) => (await chrome.storage.local.get(chaveDoc(id)))[chaveDoc(id)] || null;

async function reqDaAba(tabId) {
  return (await lerTudo("req:")).find((r) => r.portalTabId === tabId && !FINAIS.includes(r.status) && r.status !== "documento_capturado") || null;
}

async function limpar() {
  const agora = Date.now();
  for (const r of await lerTudo("req:")) {
    if (!FINAIS.includes(r.status) && r.status !== "documento_capturado" && agora - r.criadoEm > EXPIRA_MS) {
      await atualizar(r, "expirada", "Solicitação expirada sem documento emitido.");
    } else if (FINAIS.includes(r.status) && agora - r.atualizadoEm > GUARDA_DOC_MS) {
      await chrome.storage.local.remove(chaveReq(r.id));
    }
  }
  for (const d of await lerTudo("doc:")) if (agora - d.capturadoEm > GUARDA_DOC_MS) await chrome.storage.local.remove(chaveDoc(d.requestId));
}

const publico = (r) => ({ requestId: r.id, tipo: r.tipo, cnpj: r.cnpj, status: r.status, detalhe: r.detalhe, criadoEm: r.criadoEm, atualizadoEm: r.atualizadoEm });

// ---------- envio para a Central ----------
async function paraCentral(req, mensagem) {
  if (req.centralTabId == null) return false;
  try {
    const resposta = await chrome.tabs.sendMessage(req.centralTabId, { ...mensagem, origemEsperada: req.origem });
    return Boolean(resposta?.ok);
  } catch { return false; } // aba fechada ou recarregando: o documento fica guardado até a Central voltar
}

async function atualizar(req, status, detalhe) {
  req.status = status;
  req.detalhe = detalhe;
  req.atualizadoEm = Date.now();
  await gravarReq(req);
  void paraCentral(req, { mw: "status", dados: publico(req) });
  if (req.portalTabId != null) chrome.tabs.sendMessage(req.portalTabId, { mw: "status", dados: publico(req) }).catch(() => {});
  return req;
}

async function entregar(requestId) {
  const req = await lerReq(requestId);
  const doc = await lerDoc(requestId);
  if (!req || !doc) return false;
  return paraCentral(req, { mw: "documento", dados: doc });
}

// ---------- recebimento do documento ----------
async function sha256(bytes) {
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function b64ParaBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function receberDocumento(req, pdfB64, { metodo, fonte, url, verificacaoPagina = null }) {
  const bytes = b64ParaBytes(pdfB64);
  if (bytes.length < 100 || bytes.length > MAX_PDF) throw new Error("Arquivo fora do tamanho esperado para uma certidão.");
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") throw new Error("O arquivo recebido não é um PDF.");
  const doc = {
    requestId: req.id, tipo: req.tipo, cnpj: req.cnpj, nome: PORTAIS[req.tipo].nome, pdf: pdfB64, sha256: await sha256(bytes),
    tamanho: bytes.length, metodo, fonte, url: url || "", capturadoEm: Date.now(), verificacaoPagina, versaoExtensao: VERSAO,
  };
  await chrome.storage.local.set({ [chaveDoc(req.id)]: doc });
  await atualizar(req, "documento_capturado", `PDF recebido (${Math.round(bytes.length / 1024)} KB) — ${fonte}. Enviando à Central...`);
  const ok = await entregar(req.id);
  if (!ok) await atualizar(req, "documento_capturado", "Documento guardado na extensão. Abra a Central de Certidões para recebê-lo.");
  return doc;
}

// ---------- impressão oficial (Cartão CNPJ / CRF FGTS) ----------
async function imprimirAba(tabId) {
  if (!(await chrome.permissions.contains({ permissions: ["debugger"] }))) {
    throw Object.assign(new Error("Autorize a captura da impressão no painel da extensão."), { codigo: "permissao" });
  }
  const alvo = { tabId };
  await chrome.debugger.attach(alvo, "1.3");
  try {
    const r = await chrome.debugger.sendCommand(alvo, "Page.printToPDF", {
      printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, transferMode: "ReturnAsBase64",
    });
    return r.data;
  } finally {
    await chrome.debugger.detach(alvo).catch(() => {});
  }
}

async function capturarImpressao(req) {
  const portal = PORTAIS[req.tipo];
  if (portal.captura !== "impressao") throw new Error("Este portal entrega PDF: use o botão de emitir do próprio portal.");
  // Confere a página no momento da captura: título do documento + CNPJ da solicitação.
  const pagina = await chrome.tabs.sendMessage(req.portalTabId, { mw: "conferir_pagina" }, { frameId: 0 }).catch(() => null);
  if (!pagina?.documento) throw new Error(`Esta página ainda não é o documento (${portal.nome}). Conclua a emissão no portal.`);
  if (!pagina.cnpjConfere) throw new Error(`O documento exibido não é do CNPJ ${mascara(req.cnpj)}. Nada foi capturado.`);
  await chrome.tabs.sendMessage(req.portalTabId, { mw: "painel", visivel: false }).catch(() => {});
  let pdf;
  try { pdf = await imprimirAba(req.portalTabId); }
  finally { chrome.tabs.sendMessage(req.portalTabId, { mw: "painel", visivel: true }).catch(() => {}); }
  return receberDocumento(req, pdf, {
    metodo: "impressao", url: pagina.url, verificacaoPagina: true,
    fonte: `impressão oficial da página do documento (${new URL(pagina.url).hostname})`,
  });
}

// ---------- mensagens ----------
function origemPermitida(origem) { return ORIGENS_CENTRAL.includes(origem); }

async function daCentral(msg, sender) {
  // A origem vem do Chrome (sender), nunca da mensagem.
  const origem = sender.origin || (sender.url ? new URL(sender.url).origin : "");
  if (!sender.tab || sender.frameId !== 0 || !origemPermitida(origem)) throw new Error("Origem não autorizada.");
  await limpar();
  switch (msg.acao) {
    case "hello": {
      const reqs = (await lerTudo("req:")).filter((r) => r.origem === origem);
      // Documentos que não chegaram (Central fechada/recarregada) são reenviados para esta aba.
      for (const r of reqs) if (await lerDoc(r.id)) { r.centralTabId = sender.tab.id; await gravarReq(r); setTimeout(() => void entregar(r.id), 50); }
      return { versao: VERSAO, portais: Object.keys(PORTAIS), solicitacoes: reqs.filter((r) => !FINAIS.includes(r.status)).map(publico) };
    }
    case "solicitar": {
      const tipo = String(msg.dados?.tipo || "");
      const cnpj = digitos(msg.dados?.cnpj);
      if (!PORTAIS[tipo]) throw new Error("Portal não suportado pela extensão.");
      if (!cnpjValido(cnpj)) throw new Error("CNPJ inválido.");
      const ativa = (await lerTudo("req:")).find((r) => r.tipo === tipo && r.cnpj === cnpj && r.origem === origem && !FINAIS.includes(r.status) && r.status !== "documento_capturado");
      if (ativa) {
        // Mesmo documento já em andamento: leva o usuário até a aba do portal em vez de abrir outra.
        if (ativa.portalTabId != null) await chrome.tabs.update(ativa.portalTabId, { active: true }).catch(() => {});
        return publico(ativa);
      }
      const req = { id: crypto.randomUUID(), tipo, cnpj, origem, centralTabId: sender.tab.id, portalTabId: null, status: "aberta", detalhe: "Abrindo o portal oficial...", criadoEm: Date.now(), atualizadoEm: Date.now(), cnpjPreenchido: false };
      await gravarReq(req);
      const aba = await chrome.tabs.create({ url: PORTAIS[tipo].url, active: true, openerTabId: sender.tab.id, index: sender.tab.index + 1 });
      req.portalTabId = aba.id;
      await atualizar(req, "aberta", `Portal aberto. ${PORTAIS[tipo].instrucao}`);
      return publico(req);
    }
    case "cancelar": {
      const req = await lerReq(String(msg.dados?.requestId || ""));
      if (!req || req.origem !== origem) throw new Error("Solicitação não encontrada.");
      if (!FINAIS.includes(req.status)) await atualizar(req, "cancelada", "Solicitação cancelada na Central.");
      await chrome.storage.local.remove(chaveDoc(req.id));
      return publico(req);
    }
    case "confirmar_recebimento": {
      // A Central guardou o documento (navegador e/ou Supabase): a extensão apaga a sua cópia.
      const req = await lerReq(String(msg.dados?.requestId || ""));
      if (!req || req.origem !== origem) throw new Error("Solicitação não encontrada.");
      await chrome.storage.local.remove(chaveDoc(req.id));
      const recusado = msg.dados?.recusado;
      await atualizar(req, recusado ? "erro" : "entregue", recusado ? `Documento recusado pela Central: ${recusado}` : "Documento entregue à Central de Certidões.");
      return publico(req);
    }
    default: throw new Error("Ação desconhecida.");
  }
}

async function doPortal(msg, sender) {
  const tabId = sender.tab?.id;
  if (tabId == null) throw new Error("Sem aba.");
  const host = sender.url ? new URL(sender.url).hostname : "";
  const req = await reqDaAba(tabId);
  // Fora de uma solicitação da Central, a extensão não faz nada neste portal.
  if (!req || !PORTAIS[req.tipo].hosts.includes(host)) return { ativa: false };
  const portal = PORTAIS[req.tipo];
  switch (msg.acao) {
    case "contexto": return { ativa: true, requestId: req.id, tipo: req.tipo, cnpj: req.cnpj, captura: portal.captura, campos: portal.campos, marcador: portal.marcador, topo: sender.frameId === 0 };
    case "cnpj_preenchido":
      if (!req.cnpjPreenchido) { req.cnpjPreenchido = true; await atualizar(req, "cnpj_preenchido", `CNPJ ${mascara(req.cnpj)} preenchido. Aguardando você resolver o CAPTCHA e emitir.`); }
      return { ok: true };
    case "pdf_do_portal":
      await receberDocumento(req, msg.pdf, { metodo: "download", url: sender.url, fonte: `PDF entregue pelo portal (${host})` });
      return { ok: true };
    default: throw new Error("Ação desconhecida.");
  }
}

async function doPainel(msg, sender) {
  // O painel é uma página da extensão embutida na aba do portal.
  const req = await lerReq(String(msg.requestId || ""));
  if (!req || (sender.tab && sender.tab.id !== req.portalTabId)) throw new Error("Solicitação não encontrada.");
  const portal = PORTAIS[req.tipo];
  switch (msg.acao) {
    case "estado": return { ...publico(req), nome: portal.nome, orgao: portal.orgao, captura: portal.captura, instrucao: portal.instrucao, cnpjFormatado: mascara(req.cnpj) };
    case "capturar_impressao":
      if (FINAIS.includes(req.status)) throw new Error("Esta solicitação já foi encerrada.");
      await capturarImpressao(req);
      return { ok: true };
    case "importar_pdf":
      if (FINAIS.includes(req.status)) throw new Error("Esta solicitação já foi encerrada.");
      await receberDocumento(req, msg.pdf, { metodo: "importacao", fonte: `PDF importado pelo usuário: ${String(msg.nomeArquivo || "arquivo.pdf").slice(0, 120)}` });
      return { ok: true };
    case "cancelar":
      if (!FINAIS.includes(req.status)) await atualizar(req, "cancelada", "Solicitação cancelada no portal.");
      return { ok: true };
    case "painel":
      await chrome.tabs.sendMessage(req.portalTabId, { mw: "painel", minimizado: msg.minimizado, fechar: msg.fechar }, { frameId: 0 }).catch(() => {});
      return { ok: true };
    case "conferir_pagina":
      if (portal.captura !== "impressao") return { documento: false };
      return (await chrome.tabs.sendMessage(req.portalTabId, { mw: "conferir_pagina" }, { frameId: 0 }).catch(() => null)) || { documento: false };
    default: throw new Error("Ação desconhecida.");
  }
}

async function doPopup(msg) {
  await limpar();
  if (msg.acao === "listar") return { versao: VERSAO, solicitacoes: (await lerTudo("req:")).sort((a, b) => b.criadoEm - a.criadoEm).slice(0, 20).map(publico) };
  throw new Error("Ação desconhecida.");
}

chrome.runtime.onMessage.addListener((msg, sender, responder) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return false;
  const rotas = { central: daCentral, portal: doPortal, painel: doPainel, popup: doPopup };
  const rota = rotas[msg.de];
  if (!rota) return false;
  rota(msg, sender).then((dados) => responder({ ok: true, dados }), (e) => responder({ ok: false, erro: e.message || String(e), codigo: e.codigo }));
  return true;
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  for (const r of await lerTudo("req:")) {
    if (r.portalTabId === tabId && !FINAIS.includes(r.status) && r.status !== "documento_capturado") await atualizar(r, "cancelada", "A aba do portal foi fechada antes do envio do documento.");
    if (r.centralTabId === tabId) { r.centralTabId = null; await gravarReq(r); }
  }
});
