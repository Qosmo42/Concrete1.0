@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 24 LTS first.
 pause
 exit /b 1
)
if not exist "node_modules\.bin\wrangler.cmd" (
 call npm.cmd ci --no-fund --no-audit
 if errorlevel 1 (
  pause
  exit /b 1
 )
)
echo When the server says Ready, open http://127.0.0.1:8787 in your browser.
call npm.cmd run dev
if errorlevel 1 pause

