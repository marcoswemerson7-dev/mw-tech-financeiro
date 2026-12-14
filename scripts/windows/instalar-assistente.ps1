# Instalador do Assistente de Emissão de Certidões — MW TECH CONTROL (Windows)
#
# 1. Verifica Node.js e Git (instala as versões gratuitas via winget, se faltarem);
# 2. Localiza ou clona o repositório e atualiza o branch main;
# 3. Instala as dependências, incluindo Playwright e Chromium;
# 4. Cria o atalho "MW TECH — Assistente de Certidões" na área de trabalho;
# 5. Inicia o assistente e testa a porta 47321 como o MW TECH CONTROL faz.
#
# Uso: clique duas vezes em scripts\windows\instalar-assistente.cmd
#      (ou, sem o repositório: baixe só esta pasta e execute; ele clona em %USERPROFILE%\mw-tech-financeiro).

param([string]$Destino = "$env:USERPROFILE\mw-tech-financeiro", [switch]$SemTeste)

$ErrorActionPreference = "Stop"
$RepoUrl = "https://github.com/marcoswemerson7-dev/mw-tech-financeiro.git"
$Sistema = "https://mw-tech-financeiro.vercel.app"
$NomeAtalho = "MW TECH — Assistente de Certidões"
$CnpjTeste = "62.308.511/0001-22"

function Passo($t) { Write-Host ""; Write-Host "==> $t" -ForegroundColor Cyan }
function Atualiza-Path {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}
function Garante-Programa($cmd, $wingetId, $nome) {
  if (Get-Command $cmd -ErrorAction SilentlyContinue) { return }
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    throw "$nome não encontrado e o winget não está disponível. Instale $nome manualmente e execute novamente."
  }
  Write-Host "Instalando $nome (gratuito) via winget..."
  winget install --id $wingetId -e --accept-source-agreements --accept-package-agreements --silent
  Atualiza-Path
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "$nome foi instalado, mas não está no PATH. Feche e abra o instalador novamente." }
}

Passo "Verificando Node.js e Git"
Garante-Programa "node" "OpenJS.NodeJS.LTS" "Node.js LTS"
Garante-Programa "git" "Git.Git" "Git"
$nodeMajor = [int]((node -v).TrimStart("v").Split(".")[0])
if ($nodeMajor -lt 18) { throw "Node.js $(node -v) é antigo demais; é necessário 18 ou superior (winget upgrade OpenJS.NodeJS.LTS)." }
Write-Host "Node.js $(node -v) / $(git --version)"

Passo "Localizando o repositório"
$aqui = Resolve-Path (Join-Path $PSScriptRoot "..\..") -ErrorAction SilentlyContinue
if ($aqui -and (Test-Path (Join-Path $aqui "scripts\assistente-certidoes.mjs"))) { $Repo = $aqui.Path }
elseif (Test-Path (Join-Path $Destino ".git")) { $Repo = $Destino }
else {
  Write-Host "Clonando $RepoUrl em $Destino"
  git clone --branch main $RepoUrl $Destino
  if ($LASTEXITCODE -ne 0) { throw "Falha ao clonar o repositório." }
  $Repo = $Destino
}
Set-Location $Repo
Write-Host "Repositório: $Repo"

Passo "Atualizando o código (branch main)"
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne "main") { Write-Host "Aviso: o repositório está no branch '$branch'; atualizando a partir de origin/main sem trocar de branch." -ForegroundColor Yellow }
git pull --ff-only origin main
if ($LASTEXITCODE -ne 0) { Write-Host "Aviso: não foi possível avançar o branch automaticamente (alterações locais?). Seguindo com o código atual." -ForegroundColor Yellow }

Passo "Instalando dependências (npm)"
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm install falhou." }

Passo "Instalando o Chromium do Playwright"
npx playwright install chromium
if ($LASTEXITCODE -ne 0) { throw "Falha ao instalar o Chromium do Playwright." }

Passo "Criando o atalho na área de trabalho"
$desktop = [Environment]::GetFolderPath("Desktop")   # funciona também com área de trabalho no OneDrive
$lnk = Join-Path $desktop "$NomeAtalho.lnk"
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath = Join-Path $Repo "scripts\windows\iniciar-assistente.cmd"
$s.WorkingDirectory = $Repo
$s.Description = "Inicia o Assistente de Emissão de Certidões do MW TECH CONTROL (porta 47321)"
$nodeExe = (Get-Command node).Source
$s.IconLocation = "$nodeExe,0"
$s.WindowStyle = 1
$s.Save()
Write-Host "Atalho criado: $lnk"

if ($SemTeste) { exit 0 }

Passo "Iniciando o assistente e testando a comunicação na porta 47321"
$headers = @{ Origin = $Sistema }
$jaRodando = $false
try { $h = Invoke-RestMethod -Uri "http://127.0.0.1:47321/health" -Headers $headers -TimeoutSec 2; $jaRodando = [bool]$h.ok } catch {}
if (-not $jaRodando) { Start-Process -FilePath $lnk }
$h = $null
for ($i = 0; $i -lt 60 -and -not $h; $i++) {
  Start-Sleep -Seconds 1
  try { $h = Invoke-RestMethod -Uri "http://127.0.0.1:47321/health" -Headers $headers -TimeoutSec 2 } catch {}
}
if (-not $h -or -not $h.ok) { throw "O assistente não respondeu na porta 47321. Veja a janela 'MW TECH - Assistente de Certidões'." }
Write-Host "Assistente v$($h.version) respondendo para $Sistema" -ForegroundColor Green
Write-Host "Portais suportados: $($h.portais -join ', ')"

# Pedido de origem não autorizada deve ser recusado.
try { Invoke-RestMethod -Uri "http://127.0.0.1:47321/health" -Headers @{ Origin = "https://exemplo.invalid" } -TimeoutSec 2 | Out-Null; Write-Host "ATENÇÃO: origem estranha foi aceita!" -ForegroundColor Red }
catch { Write-Host "Origem não autorizada recusada corretamente." -ForegroundColor Green }

Write-Host ""
$r = Read-Host "Testar agora a emissão assistida do Cartão CNPJ $CnpjTeste? Abrirá o portal da Receita; resolva o CAPTCHA e clique em 'Imprimir' (S/N)"
if ($r -match "^[sS]") {
  Write-Host "Aguardando você concluir no navegador (até 10 minutos)..."
  try {
    $body = @{ tipo = "cartao_cnpj"; cnpj = $CnpjTeste } | ConvertTo-Json
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:47321/emitir" -Method Post -Headers $headers -ContentType "application/json" -Body $body -TimeoutSec 660
    $bytes = [Convert]::FromBase64String($res.pdf)
    $pdf = Join-Path $env:TEMP "cartao-cnpj-teste-62308511000122.pdf"
    [IO.File]::WriteAllBytes($pdf, $bytes)
    Write-Host "PDF oficial capturado ($([math]::Round($bytes.Length/1024)) KB) — $($res.fonte)" -ForegroundColor Green
    Write-Host "Salvo para conferência em $pdf"
    Start-Process $pdf
  } catch { Write-Host "Teste de emissão não concluído: $($_.ErrorDetails.Message)$($_.Exception.Message)" -ForegroundColor Yellow }
}

Write-Host ""
Write-Host "Pronto. No dia a dia: clique duas vezes em '$NomeAtalho' na área de trabalho." -ForegroundColor Green
Write-Host "Na Central ($Sistema/certidoes), o selo do assistente fica verde e as linhas com CAPTCHA mostram 'Emitir assistido'."
Write-Host "Se o Chrome perguntar se o site pode acessar dispositivos da rede local, clique em Permitir."
