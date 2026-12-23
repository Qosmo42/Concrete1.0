@echo off
setlocal
set "ROOT=%~dp0"
set "PYTHONPATH=%ROOT%src"
set "HF_HUB_OFFLINE=1"
set "TRANSFORMERS_OFFLINE=1"

if "%~1"=="" (
    if exist "%ROOT%.venv\Scripts\pythonw.exe" (
        if exist "%ROOT%Launch-AudioFlow.pyw" (
            start "" "%ROOT%.venv\Scripts\pythonw.exe" "%ROOT%Launch-AudioFlow.pyw"
            exit /b 0
        )
        start "" "%ROOT%.venv\Scripts\pythonw.exe" -m audioflow
        exit /b 0
    )
)

"%ROOT%.venv\Scripts\python.exe" -m audioflow %*
exit /b %ERRORLEVEL%
