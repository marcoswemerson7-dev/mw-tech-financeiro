# Central de Certidões — MW TECH CONTROL

Rota: `/certidoes` (menu **Financeiro**, abaixo de Notas fiscais).

## Fluxo

1. O usuário informa o CNPJ (máscara + dígitos verificadores).
2. `POST /api/certificates {action:"company"}` busca os dados cadastrais (BrasilAPI + CNPJ.ws, gratuitas)
   e devolve o catálogo de certidões já filtrado por **UF** e **município**.
3. "Emitir todas" / "Emitir" chamam `POST /api/certificates {action:"emit", tipos?}`; o servidor executa os
   conectores em fila (concorrência 3, timeout por conector, novas tentativas com backoff) e devolve
   o resultado de cada tipo — com o PDF em base64 somente quando o órgão o entregou.
4. O navegador confere o SHA-256, grava o PDF no bucket privado `certidoes` e registra documento + histórico no Appwrite.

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

## Appwrite (executar uma vez)

```bash
APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... npm run appwrite:setup
```

Cria, sem alterar o que já existe:

- `certidoes_empresas`, `certidoes_documentos`, `certidoes_historico` — `rowSecurity: true`; cada linha recebe
  leitura/edição/exclusão apenas para o usuário que a criou.
- bucket `certidoes` — `fileSecurity: true`, somente PDF, 10 MB, criptografia e antivírus.

A pasta manual existente da MW TECH (`partes_financeiras`, tipo `certidao_empresa`) é mantida
intacta e aparece no final da página.

## Variáveis de ambiente (Vercel)

- `VITE_APPWRITE_PROJECT_ID`, `VITE_APPWRITE_ENDPOINT` — já existentes (validação do JWT).
- `MW_CERTIDOES_ALLOWED_EMAILS` (opcional) — e-mails autorizados, separados por vírgula.
  Sem ela, vale `MW_FINANCE_DRIVE_ALLOWED_EMAILS`; sem nenhuma, qualquer usuário autenticado.
- `VITE_APPWRITE_CERTIDOES_BUCKET_ID` (opcional) — padrão `certidoes`.

## Auditoria

Cada consulta gera logs JSON (`scope: "certidoes"`) nos logs de runtime da Vercel (usuário, CNPJ, conector,
duração, situação e hash — nunca o PDF ou tokens) e uma linha em `certidoes_historico` com o `request_id`.
