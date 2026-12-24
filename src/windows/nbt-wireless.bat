@echo off
rem nbt-wireless for Windows: double-click this file. It starts the menu with the Python in this folder; nothing is installed on the computer.
rem With a command it does only that one, for example:  nbt-wireless.bat install --touchpad
setlocal
title nbt-wireless
pushd "%~dp0"
if errorlevel 1 goto unpack
if not exist "python\python.exe" goto unpack
if not exist "python\Lib\site-packages\paramiko\__init__.py" goto unpack
if not exist "menu.py" goto unpack
if not exist "install.py" goto unpack
"python\python.exe" menu.py %*
set "code=%errorlevel%"
popd
if not "%code%"=="0" if "%~1"=="" pause
exit /b %code%

:unpack
echo.
echo   Unpack the whole zip first.
echo.
echo   This file does not work inside the zip or alone. Close this window, right-click
echo   the zip, choose "Extract All...", open the new folder and double-click
echo   nbt-wireless.bat there.
echo.
echo   You did unpack it? Then files are missing: delete the folder and unpack the zip
echo   again. If they vanish again, look into the history of your antivirus program.
echo.
pause
exit /b 1
