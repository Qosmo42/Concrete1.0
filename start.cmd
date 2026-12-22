@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || goto error
)
set "PY=.venv\Scripts\python.exe"
"%PY%" -m pip install -r requirements.txt || goto error
"%PY%" -m unittest || goto error
echo Open http://127.0.0.1:8000 in your browser. Press Ctrl+C to stop.
"%PY%" -m uvicorn main:app --host 127.0.0.1 --port 8000
exit /b %errorlevel%
:error
echo Setup failed. Check Python 3.12, the Windows Python launcher, and network access.
pause
exit /b 1
