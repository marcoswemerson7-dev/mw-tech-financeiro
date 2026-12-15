// MW Certidões — executado no contexto da página dos portais que GERAM o PDF no navegador
// (Certidão Federal, CNDT). Quando o próprio portal cria um arquivo PDF para o usuário baixar,
// uma cópia desse PDF é repassada ao content script da extensão (mesma aba, mesma janela).
// Não altera o funcionamento do portal, não envia nada à rede e não toca no CAPTCHA.
// Fora de uma solicitação da Central, o content script ignora estas mensagens.
(() => {
  const CANAL = "mw-certidoes-captura";
  const repassar = async (blob) => {
    try {
      if (!(blob instanceof Blob) || blob.size < 100 || blob.size > 15 * 1024 * 1024) return;
      const buf = await blob.arrayBuffer();
      if (String.fromCharCode(...new Uint8Array(buf, 0, 5)) !== "%PDF-") return;
      window.postMessage({ canal: CANAL, tipo: "pdf", bytes: buf }, location.origin);
    } catch { /* ignora */ }
  };
  const original = URL.createObjectURL;
  URL.createObjectURL = function (obj) {
    const url = original.apply(this, arguments);
    if (obj instanceof Blob && (obj.type === "" || /pdf|octet-stream/i.test(obj.type))) void repassar(obj);
    return url;
  };
  const deDataUrl = (href) => { if (/^data:application\/(pdf|octet-stream)/i.test(href || "")) fetch(href).then((r) => r.blob()).then(repassar).catch(() => {}); };
  const clique = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { deDataUrl(this.href); return clique.apply(this, arguments); };
  document.addEventListener("click", (ev) => { const a = ev.target?.closest?.("a[href^='data:']"); if (a) deDataUrl(a.href); }, true);
})();
