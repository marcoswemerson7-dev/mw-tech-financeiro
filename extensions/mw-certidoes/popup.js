const $ = (id) => document.getElementById(id);
const NOMES = { cartao_cnpj: "Cartão CNPJ", federal: "Certidão Federal", cndt: "CNDT", fgts: "CRF FGTS" };
const ROTULO = { aberta: "aguardando você", cnpj_preenchido: "CNPJ preenchido", documento_capturado: "documento capturado", entregue: "entregue à Central", cancelada: "cancelada", expirada: "expirada", erro: "erro" };
const mascara = (d) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

async function permissao() {
  const tem = await chrome.permissions.contains({ permissions: ["debugger"] });
  $("permissao").textContent = tem
    ? "Autorizada. Ao enviar o Cartão CNPJ ou o CRF FGTS, o Chrome mostra por um instante o aviso de depuração enquanto gera a impressão oficial da página."
    : "Ainda não autorizada. Necessária só para Cartão CNPJ e CRF FGTS, que o portal entrega como página para imprimir. Sem ela, use Ctrl+P → Salvar como PDF e arraste o arquivo para o painel.";
  $("autorizar").hidden = tem;
  $("revogar").hidden = !tem;
}
$("autorizar").addEventListener("click", async () => { await chrome.permissions.request({ permissions: ["debugger"] }).catch(() => false); void permissao(); });
$("revogar").addEventListener("click", async () => { await chrome.permissions.remove({ permissions: ["debugger"] }).catch(() => false); void permissao(); });

async function lista() {
  const r = await chrome.runtime.sendMessage({ de: "popup", acao: "listar" });
  $("versao").textContent = "versão " + (r?.dados?.versao || chrome.runtime.getManifest().version);
  const itens = r?.dados?.solicitacoes || [];
  $("lista").replaceChildren(...(itens.length ? itens.map((s) => {
    const li = document.createElement("li");
    const b = document.createElement("b"); b.textContent = `${NOMES[s.tipo] || s.tipo} — ${mascara(s.cnpj)}`;
    const sp = document.createElement("span"); sp.textContent = `${ROTULO[s.status] || s.status} · ${new Date(s.atualizadoEm).toLocaleString("pt-BR")}`;
    li.append(b, sp); return li;
  }) : [Object.assign(document.createElement("li"), { textContent: "Nenhuma solicitação ainda." })]));
}
void permissao();
void lista();
