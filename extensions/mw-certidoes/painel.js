// Painel da solicitação, exibido na aba do portal oficial. É uma página da extensão:
// a página do portal não consegue ler nem alterar o painel.
const requestId = decodeURIComponent(location.hash.slice(1));
const $ = (id) => document.getElementById(id);
const FINAIS = ["entregue", "cancelada", "expirada", "erro"];
const ROTULO = { aberta: "Aguardando você", cnpj_preenchido: "CNPJ preenchido", documento_capturado: "Documento capturado", entregue: "Entregue à Central", cancelada: "Cancelada", expirada: "Expirada", erro: "Erro" };
let estado = null;
let minimizado = false;
let ocupado = false;

const enviar = (acao, extra = {}) => chrome.runtime.sendMessage({ de: "painel", acao, requestId, ...extra }).then((r) => {
  if (!r?.ok) throw Object.assign(new Error(r?.erro || "Falha na extensão."), { codigo: r?.codigo });
  return r.dados;
});
const mensagem = (texto, tipo = "") => { $("mensagem").textContent = texto; $("mensagem").className = "mensagem " + tipo; };

async function atualizar() {
  try { estado = await enviar("estado"); } catch (e) { mensagem(e.message, "erro"); return; }
  const fim = FINAIS.includes(estado.status);
  $("status").textContent = ROTULO[estado.status] || estado.status;
  $("status").className = "pill " + (estado.status === "entregue" ? "ok" : ["erro", "cancelada", "expirada"].includes(estado.status) ? "erro" : estado.status === "documento_capturado" ? "alerta" : "");
  $("documento").textContent = `${estado.nome} — CNPJ ${estado.cnpjFormatado}`;
  $("instrucao").textContent = fim || estado.status === "documento_capturado" ? estado.detalhe : estado.instrucao;
  const aguardando = !fim && estado.status !== "documento_capturado";
  $("soltar").hidden = !aguardando;
  $("cancelar").hidden = !aguardando;
  $("fechar").hidden = aguardando;
  $("imprimir").hidden = !(aguardando && estado.captura === "impressao");
  $("dicaImpressao").hidden = $("imprimir").hidden;
  if (estado.captura === "impressao" && aguardando) {
    const pagina = await enviar("conferir_pagina").catch(() => ({ documento: false }));
    const pronto = pagina.documento && pagina.cnpjConfere;
    $("imprimir").disabled = ocupado || !pronto;
    $("dicaImpressao").textContent = pronto ? "Documento do CNPJ conferido nesta página." : pagina.documento ? `Atenção: o documento exibido não é do CNPJ ${estado.cnpjFormatado}.` : "O botão fica disponível na página do documento emitido.";
  }
  if (estado.status === "entregue") mensagem("Documento entregue à Central de Certidões.", "ok");
}

$("imprimir").addEventListener("click", async () => {
  ocupado = true; $("imprimir").disabled = true;
  mensagem("Gerando a impressão oficial...");
  try {
    // Primeiro uso: o Chrome pergunta se a extensão pode gerar a impressão (permissão opcional "debugger").
    // Durante a captura o Chrome mostra o aviso de depuração; ela é desligada logo em seguida.
    const autorizado = await chrome.permissions.request({ permissions: ["debugger"] }).catch(() => false);
    if (!autorizado) throw new Error("Captura da impressão não autorizada. Use Ctrl+P → Salvar como PDF e arraste o arquivo para este painel.");
    await enviar("capturar_impressao");
    mensagem("Impressão oficial capturada e enviada à Central.", "ok");
  } catch (e) { mensagem(e.message, "erro"); }
  finally { ocupado = false; void atualizar(); }
});

async function importar(arquivo) {
  if (!arquivo) return;
  if (arquivo.size > 15 * 1024 * 1024) { mensagem("Arquivo grande demais para uma certidão.", "erro"); return; }
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") { mensagem("Selecione o PDF da certidão.", "erro"); return; }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  mensagem("Enviando o PDF à Central...");
  try { await enviar("importar_pdf", { pdf: btoa(bin), nomeArquivo: arquivo.name }); mensagem("PDF enviado à Central.", "ok"); }
  catch (e) { mensagem(e.message, "erro"); }
  void atualizar();
}
$("arquivo").addEventListener("change", (e) => void importar(e.target.files?.[0]));
const zona = $("soltar");
zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("arrastando"); });
zona.addEventListener("dragleave", () => zona.classList.remove("arrastando"));
zona.addEventListener("drop", (e) => { e.preventDefault(); zona.classList.remove("arrastando"); void importar(e.dataTransfer?.files?.[0]); });
zona.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") $("arquivo").click(); });

$("cancelar").addEventListener("click", async () => { try { await enviar("cancelar"); } catch (e) { mensagem(e.message, "erro"); } void atualizar(); });
$("fechar").addEventListener("click", () => void enviar("painel", { fechar: true }));
$("minimizar").addEventListener("click", () => {
  minimizado = !minimizado;
  document.body.classList.toggle("mini", minimizado);
  $("minimizar").textContent = minimizado ? "+" : "–";
  void enviar("painel", { minimizado });
});

void atualizar();
setInterval(() => { if (!ocupado) void atualizar(); }, 1500);
