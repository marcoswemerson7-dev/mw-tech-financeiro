// MW Certidões — content script dos portais oficiais.
// Só age numa aba aberta pela extensão para uma solicitação da Central; em qualquer outra visita não faz nada.
// Ações: preenche o campo de CNPJ (sem enviar o formulário e sem tocar no CAPTCHA), mostra o painel da
// solicitação e repassa ao service worker o PDF que o próprio portal gerou. Não lê senhas, cookies nem
// outros campos.
(async () => {
  const { regexCnpj, mascara } = globalThis.MW_UTIL;
  let ctx = null;
  try {
    const r = await chrome.runtime.sendMessage({ de: "portal", acao: "contexto" });
    ctx = r?.ok && r.dados?.ativa ? r.dados : null;
  } catch { /* extensão recarregada */ }
  if (!ctx) return;

  const reCnpj = regexCnpj(ctx.cnpj);
  const reDocumento = ctx.marcador ? new RegExp(ctx.marcador, "i") : null;
  let encerrada = false;

  // ---------- 1. Preenchimento do CNPJ ----------
  const visivel = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const definirValor = (el, valor) => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, valor);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  };
  const preenchidos = new WeakSet();
  let avisado = false;
  const preencher = () => {
    if (encerrada) return;
    for (const seletor of ctx.campos) {
      for (const el of document.querySelectorAll(seletor)) {
        if (!(el instanceof HTMLInputElement) || preenchidos.has(el)) continue;
        if (!["text", "tel", "search", ""].includes(el.type) || el.disabled || el.readOnly || !visivel(el) || el.value.trim()) continue;
        const valor = el.maxLength > 0 && el.maxLength < 18 ? ctx.cnpj : mascara(ctx.cnpj);
        definirValor(el, valor);
        preenchidos.add(el);
        if (!avisado) { avisado = true; chrome.runtime.sendMessage({ de: "portal", acao: "cnpj_preenchido" }).catch(() => {}); }
        return;
      }
    }
  };
  let agendado = 0;
  const observador = new MutationObserver(() => { if (!agendado) agendado = setTimeout(() => { agendado = 0; preencher(); }, 300); });
  preencher();
  observador.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => observador.disconnect(), 30 * 60 * 1000);

  // ---------- 2. PDF gerado pelo portal (repassado por captura-main.js) ----------
  const paraBase64 = (buf) => {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  if (ctx.captura === "download") {
    window.addEventListener("message", (ev) => {
      const m = ev.data;
      if (encerrada || ev.source !== window || !m || m.canal !== "mw-certidoes-captura" || m.tipo !== "pdf" || !(m.bytes instanceof ArrayBuffer)) return;
      chrome.runtime.sendMessage({ de: "portal", acao: "pdf_do_portal", pdf: paraBase64(m.bytes) }).catch(() => {});
    });
  }

  // ---------- 3. Painel da solicitação (somente no quadro principal) ----------
  if (!ctx.topo) return;
  const textoDaPagina = () => {
    let texto = document.body?.innerText || "";
    for (const f of document.querySelectorAll("iframe, frame")) {
      try { texto += "\n" + (f.contentDocument?.body?.innerText || ""); } catch { /* quadro de outra origem */ }
    }
    return texto;
  };
  const painel = document.createElement("iframe");
  painel.id = "mw-certidoes-painel";
  painel.title = "MW Certidões";
  painel.src = chrome.runtime.getURL("painel.html") + "#" + encodeURIComponent(ctx.requestId);
  painel.setAttribute("allow", "");
  painel.style.cssText = "position:fixed;right:16px;bottom:16px;width:370px;height:330px;border:0;border-radius:14px;box-shadow:0 12px 40px rgba(7,24,45,.35);z-index:2147483647;background:#fff;color-scheme:light";
  const estiloImpressao = document.createElement("style");
  estiloImpressao.textContent = "@media print{#mw-certidoes-painel{display:none!important}}";
  const montar = () => { (document.head || document.documentElement).appendChild(estiloImpressao); document.documentElement.appendChild(painel); };
  if (document.body) montar(); else document.addEventListener("DOMContentLoaded", montar, { once: true });

  chrome.runtime.onMessage.addListener((msg, sender, responder) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (msg.mw === "conferir_pagina") {
      const texto = textoDaPagina();
      responder({ documento: reDocumento ? reDocumento.test(texto) : false, cnpjConfere: reCnpj.test(texto), url: location.href });
    } else if (msg.mw === "painel") {
      if (typeof msg.visivel === "boolean") painel.style.display = msg.visivel ? "block" : "none";
      if (typeof msg.minimizado === "boolean") { painel.style.height = msg.minimizado ? "52px" : "330px"; painel.style.width = msg.minimizado ? "250px" : "370px"; }
      if (msg.fechar) { painel.remove(); observador.disconnect(); }
      responder({ ok: true });
    } else if (msg.mw === "status") {
      if (["entregue", "cancelada", "expirada", "erro"].includes(msg.dados?.status)) { encerrada = true; observador.disconnect(); }
    }
    return false;
  });
})();
