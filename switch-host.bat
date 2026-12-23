@echo off
chcp 65001 >nul
net session >nul 2>&1
if %errorlevel% equ 0 goto run
echo Requesting administrator rights via UAC...
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs -WorkingDirectory '%~dp0'"
exit /b

:run
cd /d "%~dp0"
node engine/switch-host.js
echo.
ipconfig /flushdns
echo.
pause