@echo off
chcp 65001 >nul
cd /d "%~dp0"

net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Requesting administrator rights via UAC...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs -WorkingDirectory '%~dp0'"
  exit /b
)

echo [1/4] downloading and picking up the mirror
node engine/update.js
if %errorlevel% neq 0 (
  echo.
  echo update.js failed. Not touching hosts, not starting serve, not opening the app.
  pause
  exit /b 1
)

echo.
echo [2/4] swapping hosts to mirror
node engine/switch-host.js mirror
if %errorlevel% neq 0 (
  echo.
  echo switch-host.js could not change hosts. Check mirror-domains.txt and admin rights.
  pause
  exit /b 1
)

echo.
echo [3/4] serving
netstat -ano | findstr ":443 " | findstr /i "LISTENING" >nul 2>&1
if %errorlevel% equ 0 (
  echo serve is already running in another window, skipping a new one.
) else (
  start "cdn-mirror serve" /D "%~dp0" node engine/mirror.js serve
)

echo.
echo [4/4] app
node engine/open-app.js

echo.
echo Done.
echo Keep the serve window open if it is new: it shows 404s.
echo If new 404s appear in the serve window, just click start.bat again.
echo No need to restart serve, mirror.js reads the disk on every request.
pause