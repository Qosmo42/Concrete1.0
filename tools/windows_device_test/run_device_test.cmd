@echo off
rem Deciplain Windows device test. Double-click, or run from a Command Prompt in this folder.
rem Options: --interactive (dialogs and windows, asks you), --full (installs packages privately and tests the app),
rem          --suite (with --full: also runs the unit tests, report only). Example: run_device_test.cmd --interactive --full
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -I device_test.py %*
) else (
  python -I device_test.py %*
)
echo.
echo Finished. The report file (device_test_report_*.json) is in this folder.
pause
