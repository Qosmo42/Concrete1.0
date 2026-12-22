@echo off
echo === Setting up Nexus Local AI Assistant ===
python -m venv .venv
if errorlevel 1 (
    echo Failed to create virtual environment. Ensure Python 3.10+ is installed and on PATH.
    pause
    exit /b 1
)
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r requirements.txt
playwright install chromium

if not exist .env (
    copy .env.example .env
)

echo.
echo Setup complete!
echo Make sure Ollama is installed and pull a tool-capable model, e.g.:
echo     ollama pull qwen2.5:7b
echo.
echo Then run start_web.bat or start_cli.bat.
pause
