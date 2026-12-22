@echo off
chcp 65001 >nul
title WeChat-OneBot 控制台
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_gui.ps1" %*
if errorlevel 1 (
    echo.
    echo 启动遇到问题，请查看上方提示信息。
    pause
)
