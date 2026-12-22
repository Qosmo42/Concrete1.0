@echo off
cd /d "%~dp0"
title AegisVM Bot

powershell -NoProfile -Command "if (Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'dist[\\/]bot[\\/]index\.js' }) { exit 0 } else { exit 1 }"
if %errorlevel% equ 0 (
    echo [AegisVM] Bot is already running in background.
    timeout /t 2 >nul
    exit /b 0
)

if not exist "node_modules" (
    echo [AegisVM] Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo [AegisVM] Failed to install dependencies.
        pause
        exit /b 1
    )
)

if not exist "dist\bot\index.js" (
    echo [AegisVM] Building project...
    call npm run build
    if errorlevel 1 (
        echo [AegisVM] Build failed.
        pause
        exit /b 1
    )
)

echo [AegisVM] Starting bot in background...
powershell -NoProfile -Command "$wd = (Get-Location).Path; $p = Start-Process -FilePath 'node' -ArgumentList 'dist\bot\index.js' -WorkingDirectory $wd -WindowStyle Hidden -RedirectStandardOutput (Join-Path $wd 'bot.log') -RedirectStandardError (Join-Path $wd 'bot-error.log') -PassThru; Start-Sleep -Seconds 2; if ($p.HasExited) { exit 1 } else { exit 0 }"
if errorlevel 1 (
    echo [AegisVM] Bot failed to start. Check bot-error.log:
    if exist "bot-error.log" type "bot-error.log"
    pause
    exit /b 1
)

echo [AegisVM] Bot is running in background. Use stop.bat to stop it.
timeout /t 2 >nul
