@echo off
chcp 65001 >nul
title FTCL - Hockey League Server
color 0C

cd /d "%~dp0"

echo.
echo ============================================
echo.
echo          FTCL HOCKEY LEAGUE
echo      Future Puck Cline League Chat
echo.
echo ============================================
echo.

py --version >nul 2>&1

if errorlevel 1 (
    echo Python не установлен!
    echo Скачайте Python с сайта python.org
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo Создание окружения сайта...
    py -m venv .venv
    if errorlevel 1 goto error
)

echo Проверка необходимых библиотек...

".venv\Scripts\python.exe" -m pip install Flask waitress Pillow Flask-Limiter

if errorlevel 1 goto error

echo.
echo Запуск сервера FTCL...
echo.

".venv\Scripts\python.exe" app.py

pause
exit /b

:error
echo.
echo Ошибка установки. Проверьте подключение к интернету.
pause