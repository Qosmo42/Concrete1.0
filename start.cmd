@echo off
setlocal
cd /d "%~dp0"
where uv >nul 2>nul || (echo Install uv from https://docs.astral.sh/uv/ first & pause & exit /b 1)
set "ASSETS=src\docxfoundry\assets\studio"
set "REBUILD="
for %%F in (index.html studio.css studio.js THIRD_PARTY.txt) do if not exist "%ASSETS%\%%F" set "REBUILD=yes"
if not defined REBUILD if exist ".git" (
  powershell.exe -NoProfile -Command "if (Get-ChildItem -File studio | Where-Object { $_.LastWriteTimeUtc -gt (Get-Item '%ASSETS%\studio.js').LastWriteTimeUtc }) { exit 1 }"
  if errorlevel 1 set "REBUILD=yes"
)
if defined REBUILD (
  where npm.cmd >nul 2>nul || (echo Install Node.js with npm to build Studio from source. & pause & exit /b 1)
  call npm.cmd ci --prefix studio --no-audit --no-fund || (pause & exit /b 1)
  call npm.cmd run build --prefix studio || (pause & exit /b 1)
)
uv run --locked --python 3.12 --extra desktop --extra agent docxfoundry studio --native
if errorlevel 1 pause
