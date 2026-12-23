@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto setup
if exist "frontend\dist\index.html" goto run
:setup
call scripts\Setup.cmd || goto failed
:run
set PYTHONUTF8=1
".venv\Scripts\python.exe" scripts/local_server.py --open
if not errorlevel 1 exit /b 0
:failed
echo Check TROUBLESHOOTING.md
pause
exit /b 1
