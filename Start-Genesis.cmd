@echo off
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" day8.py
) else if exist "..\..\work\genesis-env\Scripts\python.exe" (
  "..\..\work\genesis-env\Scripts\python.exe" day8.py
) else (
  echo Follow the Python setup in README.md first.
  pause
)
if errorlevel 1 pause
