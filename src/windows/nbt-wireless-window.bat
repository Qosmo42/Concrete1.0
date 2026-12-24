@echo off
rem nbt-wireless for Windows, experimental: double-click this file. It opens a window, with the Python in this folder; nothing is installed on the computer.
rem nbt-wireless.bat beside it is the menu, which does the same without a window.
setlocal
pushd "%~dp0"
if errorlevel 1 goto unpack
if not exist "python\pythonw.exe" goto unpack
if not exist "python\Lib\site-packages\paramiko\__init__.py" goto unpack
if not exist "window.py" goto unpack
if not exist "install.py" goto unpack
start "" "python\pythonw.exe" window.py
exit /b 0

:unpack
echo.
echo   Unpack the whole zip first.
echo.
echo   This file does not work inside the zip or alone. Close this window, right-click
echo   the zip, choose "Extract All...", open the new folder and double-click
echo   nbt-wireless-window.bat there.
echo.
echo   You did unpack it? Then files are missing: delete the folder and unpack the zip
echo   again. If they vanish again, look into the history of your antivirus program.
echo.
pause
exit /b 1
