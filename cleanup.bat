@echo off
chcp 65001 >nul
cd /d "%~dp0"

net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Requesting administrator rights via UAC...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs -WorkingDirectory '%~dp0'"
  exit /b
)

echo [1/4] switching hosts to live for the cleanup
node engine/switch-host.js live
if %errorlevel% neq 0 (
  echo.
  echo Could not switch hosts to live. Check mirror-domains.txt.
  pause
  exit /b 1
)
ipconfig /flushdns >nul

echo.
echo [2/4] checking and cleaning the mirror
echo Removing: hosts outside mirror-domains.txt, empty files, .part, broken js/css, gzip junk,
echo plus files in active hosts untouched for more than 30 days.
node engine/cleanup.js --days=30 --apply

echo.
echo [3/4] returning hosts to mirror
node engine/switch-host.js mirror
if %errorlevel% neq 0 (
  echo.
  echo Cleanup ran, but returning mirror failed. Check mirror-domains.txt.
  pause
  exit /b 1
)
ipconfig /flushdns >nul

echo.
echo [4/4] done
echo If you changed site.txt or mirror-domains.txt, click start.bat to pick up the new graph.
pause