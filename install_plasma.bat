@echo off
cd /d "%~dp0"
py -m pip install pyvda pystray pillow
if errorlevel 1 (
  pause
  exit /b 1
)
start "" pyw "%~dp0plasma_desktops.pyw"
