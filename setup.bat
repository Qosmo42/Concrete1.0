@echo off
title Internship Assistant - One-Time Setup
cd /d "%~dp0"
echo Creating virtual environment...
python -m venv .venv
if errorlevel 1 (
    echo Failed to create virtual environment. Make sure Python 3.11+ is installed and on PATH.
    pause
    exit /b 1
)
call .venv\Scripts\activate.bat
echo Installing dependencies...
pip install --upgrade pip
pip install -r requirements.txt
echo Installing Playwright Chromium browser...
playwright install chromium
if not exist ".env" (
    if exist "profile.template.txt" (
        copy profile.template.txt .env >nul
        echo Created .env from profile.template.txt.
    )
)
if not exist "resume" mkdir resume
if not exist "data" mkdir data
if not exist "screenshots" mkdir screenshots
echo.
echo Setup complete! Double-click the "Internship Assistant" icon on your Desktop to launch.
pause
