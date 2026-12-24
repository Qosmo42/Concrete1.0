@echo off
chcp 65001 >nul
setlocal

cd /d "%~dp0"

title FreeNet Builder

echo ========================================
echo           FreeNet Desktop
echo             EXE Builder
echo ========================================
echo.

set "PYTHON=python"

if exist ".venv\Scripts\python.exe" (
    set "PYTHON=.venv\Scripts\python.exe"
)

echo [1/3] Checking Python...

"%PYTHON%" --version

if errorlevel 1 goto error

echo.
echo [2/3] Checking dependencies...

"%PYTHON%" -m pip install -r requirements.txt

if errorlevel 1 goto error

echo.
echo [3/3] Building application...

"%PYTHON%" -m PyInstaller ^
    --noconfirm ^
    --clean ^
    --windowed ^
    --onefile ^
    --name FreeNet ^
    main.py

if errorlevel 1 goto error

echo.
echo ========================================
echo BUILD SUCCESSFUL
echo ========================================
echo.
echo File: %~dp0dist\FreeNet.exe
echo.

start "" "%~dp0dist"

pause
exit /b 0

:error

echo.
echo ========================================
echo BUILD FAILED
echo ========================================

pause
exit /b 1