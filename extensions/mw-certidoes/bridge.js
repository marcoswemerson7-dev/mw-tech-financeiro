// MW Certidões — ponte com o MW TECH CONTROL (content script só nas origens da Central).
//
// Protocolo com a página (window.postMessage, mesma origem):
//   página → extensão: { canal: "mw-certidoes", para: "extensao", id, acao, dados }
//   extensão → página: { canal: "mw-certidoes", para: "central", id, ok, dados | erro }   (resposta)
//                      { canal: "mw-certidoes", para: "central", evento: "status" | "documento", dados }
// Só mensagens da própria janela e da própria origem são aceitas; a origem é conferida de novo no service worker.
(() => {
  const CANAL = "mw-certidoes";
  const ACOES = new Set(["hello", "solicitar", "cancelar", "confirmar_recebimento"]);
  const paraPagina = (m) => window.postMessage({ canal: CANAL, para: "central", ...m }, location.origin);

  window.addEventListener("message", (ev) => {
    const m = ev.data;
    if (ev.source !== window || ev.origin !== location.origin || !m || m.canal !== CANAL || m.para !== "extensao" || !ACOES.has(m.acao)) return;
    let dados;
    try { dados = JSON.parse(JSON.stringify(m.dados ?? {})); } catch { dados = {}; }
    chrome.runtime.sendMessage({ de: "central", acao: m.acao, dados })
      .then((r) => paraPagina({ id: m.id, ok: Boolean(r?.ok), dados: r?.dados, erro: r?.erro }))
      .catch((e) => paraPagina({ id: m.id, ok: false, erro: "Extensão MW Certidões indisponível: " + (e?.message || e) }));
  });

  chrome.runtime.onMessage.addListener((msg, sender, responder) => {
    if (sender.id !== chrome.runtime.id || (msg.mw !== "status" && msg.mw !== "documento")) return false;
    if (msg.origemEsperada && msg.origemEsperada !== location.origin) { responder({ ok: false }); return false; }
    paraPagina({ evento: msg.mw, dados: msg.dados });
    responder({ ok: true });
    return false;
  });

  // Avisa a página de que a extensão está presente (a página também pode perguntar com "hello").
  const anunciar = () => paraPagina({ evento: "pronta", dados: { versao: chrome.runtime.getManifest().version } });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", anunciar, { once: true }); else anunciar();
})();
