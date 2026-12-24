@echo off
title FreeNet Desktop
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo.
    echo ERROR: Python virtual environment not found.
    echo.
    pause
    exit /b 1
)

if not exist "main.py" (
    echo.
    echo ERROR: main.py not found.
    echo.
    pause
    exit /b 1
)

".venv\Scripts\python.exe" main.py

if errorlevel 1 (
    echo.
    echo FreeNet Desktop encountered an error.
    echo.
    pause
)