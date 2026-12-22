@echo off
cd /d "%~dp0"
title Stop AegisVM Bot

powershell -NoProfile -Command "$procs = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'dist[\\/]bot[\\/]index\.js' }; if ($procs) { $procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; exit 0 } else { exit 1 }"
if %errorlevel% equ 0 (
    echo [AegisVM] Bot stopped.
) else (
    echo [AegisVM] Bot is not running.
)

pause
