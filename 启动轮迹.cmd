@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -X utf8 -B server.py
) else (
  python -X utf8 -B server.py
)
if errorlevel 1 pause
