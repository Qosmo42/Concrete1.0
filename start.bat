@echo off
setlocal
call "%~dp0setup.bat" --launch %*
exit /b %ERRORLEVEL%
