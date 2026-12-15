# MW Certidões — extensão Chrome (Manifest V3)

Integra o MW TECH CONTROL (`/certidoes`) aos portais oficiais de certidões. A emissão acontece no Chrome
normal do usuário, e o CAPTCHA é resolvido pelo próprio usuário.

## Instalar (local)

1. Baixe o pacote em `https://mw-tech-financeiro.vercel.app/extensoes/mw-certidoes.zip` (ou gere com
   `npm run extensao:zip`, que cria `public/extensoes/mw-certidoes.zip`).
2. Descompacte. Será criada a pasta `mw-certidoes`.
3. Abra `chrome://extensions`, ative **Modo do desenvolvedor** e clique em **Carregar sem compactação**.
   Selecione a pasta `mw-certidoes`.
4. Abra a Central de Certidões. O selo “Extensão MW Certidões conectada” aparece no topo.

Para atualizar, substitua a pasta pelo conteúdo do ZIP novo e clique em ↻ no cartão da extensão em
`chrome://extensions`.

## Fluxo

1. Central → **Emitir com a extensão**. A extensão cria uma solicitação com id próprio e abre o portal oficial
   numa aba nova.
2. A extensão preenche o campo de CNPJ. Ela não envia o formulário e não toca no CAPTCHA.
3. O usuário resolve o CAPTCHA e emite. Um painel no canto da aba mostra o andamento.
4. O documento é capturado (veja a tabela) e entregue à aba da Central que fez o pedido.
5. A Central confere o hash SHA-256 e o CNPJ no texto do PDF, recusa documentos de outro CNPJ, guarda uma cópia
   no navegador (IndexedDB) e oferece o arquivamento no Supabase. Só depois disso a extensão apaga a sua cópia.

| Portal | Como o documento é obtido |
|---|---|
| Cartão CNPJ (Receita) | Página com botão “Imprimir”. Botão **Enviar impressão oficial** no painel: confere na página o título “Comprovante de Inscrição e de Situação Cadastral” e o CNPJ, e gera a impressão da página (a mesma de Ctrl+P → Salvar como PDF, com data e endereço no rodapé). |
| CRF FGTS (Caixa) | Igual, conferindo “Certificado de Regularidade do FGTS” e o CNPJ. |
| Certidão Federal (RFB/PGFN) | O portal gera o PDF no navegador, e a extensão recebe esse mesmo arquivo. |
| CNDT (TST) | O TST envia o PDF como download do servidor. Arraste o arquivo baixado (da barra de downloads do Chrome) para o painel. |

Em qualquer portal, o painel aceita o PDF arrastado. Se um portal mudar e a captura automática deixar de funcionar,
a emissão manual com importação do PDF continua disponível, inclusive pelo botão “Enviar PDF oficial” da Central.

## Controle das solicitações

- Cada pedido tem id aleatório, tipo, CNPJ, aba da Central e aba do portal.
- Status: aberta → CNPJ preenchido → documento capturado → entregue. Também pode terminar em cancelada, expirada ou erro.
- Cancelar na Central ou no painel encerra só aquela solicitação. Fechar a aba do portal também cancela.
- Se a Central estiver fechada quando o documento for capturado, a extensão o guarda (até 7 dias) e entrega quando
  a Central for aberta de novo.

## Permissões e privacidade

| Permissão | Por quê |
|---|---|
| `storage` | Guardar o estado das solicitações e documentos ainda não entregues. |
| Acesso aos sites (content scripts) | Só as origens da Central (`mw-tech-financeiro.vercel.app`, `control.mwtechsistemas.com.br`, `localhost` para desenvolvimento) e os caminhos dos 4 portais. |
| `debugger` (opcional) | Pedida no primeiro uso de **Enviar impressão oficial**, só para gerar a impressão da aba do portal. O Chrome mostra o aviso de depuração durante a captura, que é desligada em seguida. Pode ser revogada no popup da extensão. |

- A extensão não lê senhas, cookies, tokens ou campos de formulário além do campo de CNPJ que ela mesma preenche.
- Nos portais, ela só age nas abas que abriu para uma solicitação ativa. Visitas comuns ao portal ficam intocadas.
- A ponte com a Central aceita apenas mensagens da própria página e da própria origem. O service worker confere
  a origem pelo Chrome (`sender.origin`).
- Nenhum dado é enviado a servidores pela extensão. O documento vai só para a aba da Central.
- Nenhum CAPTCHA, login ou mecanismo de segurança é contornado, e a automação não é ocultada.

## Arquivos

- `manifest.json`: permissões e content scripts.
- `portais.js`: portais suportados (URLs, campos de CNPJ, tipo de captura, título do documento).
- `background.js`: service worker com solicitações, captura, entrega e expiração.
- `bridge.js`: ponte com a Central (window.postMessage na mesma origem).
- `portal.js`: preenchimento do CNPJ, conferência da página e painel (somente em solicitação ativa).
- `captura-main.js`: recebe o PDF gerado pelo próprio portal (Certidão Federal / CNDT).
- `painel.*`: painel da solicitação dentro da aba do portal (página da extensão, isolada do portal).
- `popup.*`: solicitações recentes e autorização da captura de impressão.
- `test/e2e.mjs`: teste ponta a ponta (Chrome + extensão + Central real, com serviços simulados).

## Teste

```bash
npm run extensao:teste            # Windows/macOS
xvfb-run -a npm run extensao:teste  # Linux sem tela
```
