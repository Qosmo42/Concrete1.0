@echo off
title Tutor Visual de Adobe - Servidor KAMRUI E3B
cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo [ERROR] No se encontro el entorno virtual 'venv'.
    echo Ejecuta primero: powershell -ExecutionPolicy Bypass -File instalar_kamrui_e3b.ps1
    pause
    exit /b 1
)

echo Iniciando Tutor Visual de Adobe (Perfil KAMRUI E3B)...
venv\Scripts\python.exe servidor_tutor.py
pause
