@echo off
setlocal
set "ROOT=%~dp0"
if "%~1"=="" (
    echo Usage: Launch-AudioFlow-Transcribe.cmd ^<audio_file^> [--system-audio ^<file^>] [--language it^|en^|auto] [--output-dir ^<dir^>]
    exit /b 1
)
call "%ROOT%Launch-AudioFlow.cmd" --transcribe %*
exit /b %ERRORLEVEL%
