@echo off
cd /d "%~dp0"
echo [Gemini-Web2API] Starting server on http://127.0.0.1:8099 ...
".venv\Scripts\python.exe" server.py
pause
