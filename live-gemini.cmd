@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || goto error
)
".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto error
echo Full suite uses 24 to 36 Gemini requests. Provider charges may apply.
".venv\Scripts\python.exe" live_gemini.py --prompt %*
set "rc=%errorlevel%"
pause
exit /b %rc%
:error
echo Setup failed. Check Python 3.12 and pip connectivity.
pause
exit /b 1
