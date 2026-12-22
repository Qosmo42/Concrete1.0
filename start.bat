@echo off
title Internship Assistant
cd /d "%~dp0"
if not exist ".venv\Scripts\activate.bat" (
    echo Virtual environment not found. Running one-time setup first...
    call setup.bat
    if not exist ".venv\Scripts\activate.bat" (
        exit /b 1
    )
)
call .venv\Scripts\activate.bat
echo Starting Internship Assistant Dashboard...
streamlit run app.py
