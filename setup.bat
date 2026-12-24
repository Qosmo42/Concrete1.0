@echo off
setlocal
cd /d "%~dp0"
py -3.12 -c "import struct; raise SystemExit(struct.calcsize('P') != 8)" >nul 2>&1
if not errorlevel 1 goto launcher
python -c "import sys,struct; raise SystemExit(not(sys.version_info[:2] == (3,12) and struct.calcsize('P') == 8))" >nul 2>&1
if not errorlevel 1 goto python
echo Python 3.12 64-bit was not detected.
echo Install it from https://www.python.org/downloads/ and try again.
pause
exit /b 1
:launcher
py -3.12 "%~dp0setup_windows.py" %*
goto finish
:python
python "%~dp0setup_windows.py" %*
:finish
set "result=%ERRORLEVEL%"
if not "%result%"=="0" pause
exit /b %result%
