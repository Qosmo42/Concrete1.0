@echo off
REM start.bat - jalanin bridge Snaptgen sekali klik
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo [!] .venv belum ada. Jalankan dulu:
  echo     python -m venv .venv
  echo     .venv\Scripts\pip install -r requirements.txt
  pause
  exit /b 1
)

if not exist ".env" (
  echo [!] File .env belum ada. Salin dari contoh lalu isi token + kredensial Kali:
  echo     copy .env.example .env
  pause
  exit /b 1
)

echo Menjalankan bridge Snaptgen...
echo Live view: http://127.0.0.1:17614
echo (tutup jendela ini atau Ctrl+C untuk berhenti)
echo.
".venv\Scripts\python.exe" bridge.py

echo.
echo Bridge berhenti.
pause
