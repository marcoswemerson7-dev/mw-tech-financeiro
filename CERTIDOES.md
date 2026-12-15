# Central de Certidões — MW TECH CONTROL

Rota: `/certidoes` (menu **Financeiro**, abaixo de Notas fiscais).

## Fluxo

1. O usuário informa o CNPJ (máscara + dígitos verificadores).
2. `POST /api/certificates {action:"company"}` busca os dados cadastrais (BrasilAPI + CNPJ.ws, gratuitas)
   e devolve o catálogo de certidões já filtrado por **UF** e **município**.
3. "Emitir todas" / "Emitir" chamam `POST /api/certificates {action:"emit", tipos?}`; o servidor executa os
   conectores em fila (concorrência 3, timeout por conector, novas tentativas com backoff) e devolve
   o resultado de cada tipo — com o PDF em base64 somente quando o órgão o entregou.
4. O navegador confere o SHA-256 e envia o PDF à Edge Function `mw-certidoes` (Supabase do MW TECH CONTROL),
   que grava no bucket privado `certidoes` e registra documento + versão. Se o arquivamento falhar, o PDF
   recebido continua visível/baixável na tela com o aviso **arquivamento pendente**.

Uma certidão **nunca** aparece como emitida/negativa/positiva sem PDF oficial (a regra é aplicada
no servidor, no cliente e em `persistResult`).

## Situação de cada órgão (verificada em 13/12/2026, rede da Vercel)

| Certidão | Integração |
|---|---|
| Consolidada TCU (TCU, CNJ/CNIA, CEIS, CNEP) | **Automática** — API pública `certidoes-apf.apps.tcu.gov.br`, PDF oficial |
| CEIS / CNEP | **Automática** — resultado e PDF da consolidada TCU |
| Simples Nacional / Inscrição estadual | Consulta automática (dados abertos); comprovante oficial exige hCaptcha |
| Cartão CNPJ, Certidão Federal, CNDT, CRF FGTS | Intervenção — CAPTCHA no portal do órgão |
| CGU correcional | Intervenção — portal bloqueia acesso automatizado (HTTP 403) |
| SEFAZ-PI, Dívida ativa PI, TJPI, TCE-PI, JUCEPI | Intervenção — sem API pública / login gov.br / taxa |
| SICAF | Intervenção — login gov.br do representante |
| Municipal | Ribeiro Gonçalves/PI cadastrado; demais municípios "Integração pendente" |

Nas linhas com intervenção: **Emitir** abre o portal oficial e **Enviar PDF** arquiva o documento
(situação, emissão, validade e código de autenticidade), com hash e histórico.
Nenhum CAPTCHA, login ou certificado digital é contornado, e nenhuma API paga é usada.

## Adicionar um órgão

- Só link/manual: inclua a definição em `api/_lib/certidoes/catalog.ts` (e a UF em `STATE_ISSUERS` ou o município em `MUNICIPAL_PORTALS`).
- Automático: crie `api/_lib/certidoes/connectors/<id>.ts` implementando `Connector` (`types.ts`), registre em
  `registry.ts` e aponte `conector: "<id>"` na definição. Para portais que exigem navegador sem CAPTCHA,
  o conector pode chamar um worker Playwright na VPS (não incluído: nenhum portal elegível foi encontrado).

## Armazenamento — Supabase do MW TECH CONTROL (mesmo padrão do Despachante)

O login continua no Appwrite. O navegador envia o JWT do Appwrite no cabeçalho `X-Appwrite-JWT`; a Edge Function
`mw-certidoes` valida o JWT em `/account` e usa a service role apenas no servidor. Nenhum dado do Appwrite é migrado ou apagado.

- Migração: `supabase/migrations/20261213220000_central_certidoes.sql` — tabelas `cert_empresas`, `cert_documentos`,
  `cert_versoes` (histórico permanente, versões anteriores preservadas), `cert_notificacoes`, `cert_config`;
  RLS ativo sem policies (sem acesso por anon/authenticated); bucket privado `certidoes` (PDF, 10 MB);
  job `pg_cron` diário 06:17 (Brasília) que renova TCU/CEIS/CNEP, gera alertas de 30/15/7/1 dias e marca vencidas.
- Função: `supabase/functions/mw-certidoes` — implantar com **verify_jwt desligado** (a função faz a própria autenticação).
  No primeiro acesso ela registra a própria URL em `cert_config.function_url`, usada pelo agendamento.

```bash
supabase link --project-ref <ref-do-projeto-MW>
supabase db push
supabase functions deploy mw-certidoes --no-verify-jwt
```

Na Vercel, `VITE_MW_SUPABASE_URL` deve apontar para esse projeto (é a mesma variável do Despachante).

A pasta manual existente da MW TECH (`partes_financeiras`, tipo `certidao_empresa`, Appwrite) é mantida
intacta e aparece no final da página.

## Extensão Chrome “MW Certidões” (recomendada)

Para Cartão CNPJ, Certidão Federal, CNDT e CRF FGTS, que exigem CAPTCHA, a emissão acontece no **Chrome normal do
usuário**. O CAPTCHA é resolvido por ele, sem automação.

1. Na Central, botão **Emitir com a extensão**: abre o portal oficial numa aba nova, com o CNPJ preenchido.
2. O usuário resolve o CAPTCHA e emite.
3. O documento volta para a Central, que confere o CNPJ no texto do PDF, guarda uma cópia neste navegador
   (IndexedDB) e oferece o arquivamento no Supabase. Visualização e download funcionam mesmo com o Supabase fora do ar.

Como cada portal entrega o documento:

| Documento | Captura |
|---|---|
| Cartão CNPJ, CRF FGTS | página com botão “Imprimir”: no painel da extensão, **Enviar impressão oficial** (só se a página tiver o título do documento e o CNPJ da solicitação) |
| Certidão Federal | PDF gerado pelo próprio portal: volta automaticamente |
| CNDT | PDF baixado do servidor do TST: arrastar o arquivo para o painel da extensão |
| Qualquer portal | arrastar o PDF para o painel da extensão ou usar “Enviar PDF oficial” na Central (com conferência do CNPJ) |

Instalação: baixe `/extensoes/mw-certidoes.zip` (gerado no build por `npm run extensao:zip`), descompacte,
abra `chrome://extensions`, ative o **Modo do desenvolvedor** e clique em **Carregar sem compactação**.
Detalhes, permissões e segurança: `extensions/mw-certidoes/README.md`.
Teste ponta a ponta: `npm run extensao:teste` (no Linux sem tela: `xvfb-run -a npm run extensao:teste`).

## Assistente local (alternativa com Playwright)

O assistente local abre o portal oficial num Chromium controlado pelo Playwright e preenche o CNPJ. O usuário
resolve o CAPTCHA/login e emite, e o PDF volta à Central. Alguns portais rejeitam o CAPTCHA nesse navegador
controlado; nesse caso, use a extensão.

```bash
npm install && npx playwright install chromium
npm run certidoes:assistente
```

No Windows, `scripts\windows\instalar-assistente.cmd` instala tudo e cria o atalho na área de trabalho.
O assistente escuta apenas em `127.0.0.1:47321` e só aceita chamadas da Central. Quando a extensão está
instalada, a Central usa a extensão nos portais que ela suporta.

## Variáveis de ambiente

- Vercel: `VITE_APPWRITE_PROJECT_ID`, `VITE_APPWRITE_ENDPOINT` (JWT), `VITE_MW_SUPABASE_URL`.
- Vercel (opcional): `MW_CERTIDOES_ALLOWED_EMAILS` — e-mails autorizados, separados por vírgula.
  Sem ela, vale `MW_FINANCE_DRIVE_ALLOWED_EMAILS`; sem nenhuma, qualquer usuário autenticado.
- Supabase (função): `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` (automáticas), `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`
  (padrões do MW TECH já embutidos).

## Auditoria

Cada consulta gera logs JSON (`scope: "certidoes"`) nos logs de runtime da Vercel (usuário, CNPJ, conector,
duração, situação e hash — nunca o PDF ou tokens) e uma linha em `cert_versoes` com o `request_id`.
