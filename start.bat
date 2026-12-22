@echo off
setlocal EnableExtensions
title Supreme Roofing Studio
color 0A

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "PORT=9920"
set "NODE=C:\Program Files\nodejs\node.exe"

echo.
echo  Supreme Roofing Studio
echo  App  http://127.0.0.1:%PORT%/
echo  n8n  http://127.0.0.1:5678/   (tag supreme-roofing only)
echo.

if not exist "%ROOT%\tools\preview.mjs" (
  echo  [X] No encuentro Studio en:
  echo      %ROOT%
  echo.
  pause
  exit /b 1
)

if not exist "%NODE%" (
  set "NODE="
  for /f "delims=" %%P in ('where node 2^>nul') do (
    if not defined NODE set "NODE=%%P"
  )
)
if not defined NODE (
  echo  [X] No encuentro Node.js.
  echo.
  pause
  exit /b 1
)

where docker >nul 2>&1
if not errorlevel 1 (
  echo  Arrancando n8n + Redis ya existentes. No los recreo.
  docker start redis_n8n n8n n8n-worker nova-postgres platform-api >nul 2>&1
)

echo  Liberando puerto %PORT% si hace falta...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p=%PORT%; $ids=Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; foreach($id in $ids){ if($id -and $id -ne 0){ try{ Stop-Process -Id $id -Force -ErrorAction Stop; Write-Host ('  closed PID '+$id) } catch {} } }; Start-Sleep -Milliseconds 600"

cd /d "%ROOT%"
echo.
echo  Deja esta ventana abierta. Ctrl+C para parar.
echo.
start "" "http://127.0.0.1:%PORT%/"
"%NODE%" tools\preview.mjs
set "ERR=%ERRORLEVEL%"
echo.
if not "%ERR%"=="0" (
  echo  [X] Studio se cayo ^(codigo %ERR%^).
  echo.
  pause
  exit /b %ERR%
)
echo  Studio detenido.
pause
