@echo off
rem MW TECH CONTROL - Assistente de Emissao de Certidoes
rem Iniciado pelo atalho da area de trabalho. Mantenha esta janela aberta enquanto emite certidoes.
setlocal
chcp 65001 >nul
title MW TECH - Assistente de Certidoes (porta 47321)
cd /d "%~dp0..\.."

curl.exe -s -m 2 -H "Origin: https://mw-tech-financeiro.vercel.app" http://127.0.0.1:47321/health | find "version" >nul
if not errorlevel 1 (
  echo O assistente ja esta em execucao em outra janela.
  start "" "https://mw-tech-financeiro.vercel.app/certidoes"
  timeout /t 5 >nul
  exit /b 0
)

where node >nul 2>nul || (
  echo Node.js nao encontrado. Execute scripts\windows\instalar-assistente.cmd primeiro.
  pause
  exit /b 1
)

rem Atualiza o codigo (somente avanco rapido do branch main; alteracoes locais nunca sao descartadas).
where git >nul 2>nul && git pull --ff-only -q origin main 2>nul && echo Codigo atualizado.

if not exist "node_modules\playwright\package.json" (
  echo Instalando dependencias...
  call npm install --no-audit --no-fund
  call npx playwright install chromium
)

start "" "https://mw-tech-financeiro.vercel.app/certidoes"
call npm run certidoes:assistente
echo.
echo O assistente foi encerrado.
pause
