@echo off
rem Instala o Assistente de Certidoes do MW TECH CONTROL e cria o atalho na area de trabalho.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-assistente.ps1" %*
pause
