@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.13 or newer from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
echo Open http://localhost:4000 when NOVIA is running. Keep this window open.
echo The first administrator login is saved in data\first-login.txt.
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:4000"
node local.mjs
pause
