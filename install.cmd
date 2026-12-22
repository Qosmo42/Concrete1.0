@echo off
setlocal
title Claude Chat Sync Setup
set "FILES=%~dp0files"
set "GIT_URL=https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.2/Git-2.56.1.2-64-bit.exe"
set "GIT_SHA=4666c08263a3d9e2b2631cc27a4b4b4fac67ce9815470b8fe10219dc09bd8b1f"
set "PY_URL=https://www.python.org/ftp/python/3.13.17/python-3.13.17-amd64.exe"
set "PY_SHA=5da012101ba2e17113a9a1cd901e9ce1441086f2b7ecb5de06ec94163899a190"
if not exist "%FILES%\claude_chat_sync.pyw" (
  echo The "files" folder is missing. Copy the whole setup folder first, then run install.cmd from there.
  goto fail
)
call :find_python
if /i "%~1"=="uninstall" goto uninstall

echo [1/3] Git
call :find_git
if defined GIT_OK (echo       already installed) else (
  call :fetch git-setup.exe "%GIT_URL%" %GIT_SHA% || goto fail
  echo       installing. Press Yes if Windows asks for permission...
  start "" /wait "%FILES%\git-setup.exe" /SILENT /NORESTART /NOCANCEL /SP- /SUPPRESSMSGBOXES
  call :find_git
)
if not defined GIT_OK (echo Git was not installed. & goto fail)

echo [2/3] Python
if defined PY (echo       already installed) else (
  call :fetch python-setup.exe "%PY_URL%" %PY_SHA% || goto fail
  echo       installing...
  start "" /wait "%FILES%\python-setup.exe" /passive InstallAllUsers=0 Include_launcher=0 Include_test=0
  call :find_python
)
if not defined PY (echo Python was not installed. & goto fail)

echo [3/3] Claude Chat Sync
%PY% "%FILES%\claude_chat_sync.pyw" --install
if errorlevel 1 goto fail
echo.
echo Setup finished.
pause
exit /b 0

:uninstall
if not defined PY (echo Python was not found, so the app cannot be running. & goto fail)
%PY% "%FILES%\claude_chat_sync.pyw" --uninstall
pause
exit /b 0

:fail
echo.
echo Setup did not finish. Nothing in your Claude chats was changed.
pause
exit /b 1

:find_git
set "GIT_OK="
where git >nul 2>nul && set "GIT_OK=1"
if exist "%ProgramFiles%\Git\cmd\git.exe" set "GIT_OK=1"
if exist "%LOCALAPPDATA%\Programs\Git\cmd\git.exe" set "GIT_OK=1"
exit /b 0

:find_python
set "PY="
python "%FILES%\check_python.py" >nul 2>nul && set "PY=python" && exit /b 0
py -3 "%FILES%\check_python.py" >nul 2>nul && set "PY=py -3" && exit /b 0
set "OWN=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not exist "%OWN%" exit /b 0
"%OWN%" "%FILES%\check_python.py" >nul 2>nul && set PY="%OWN%"
exit /b 0

:fetch
rem Uses the copy in "files". If it is missing or damaged, downloads it. Runs nothing with a wrong checksum.
if not "%PROCESSOR_ARCHITECTURE%"=="AMD64" (echo This setup needs 64-bit Windows. & exit /b 1)
call :verify "%FILES%\%~1" %3 && exit /b 0
echo       downloading %~1...
curl.exe -fL --retry 3 -# -o "%FILES%\%~1" "%~2"
call :verify "%FILES%\%~1" %3 && exit /b 0
echo Could not get a correct copy of %~1. Check the internet connection.
exit /b 1

:verify
if not exist "%~1" exit /b 1
certutil -hashfile "%~1" SHA256 | findstr /i /x "%2" >nul
exit /b %errorlevel%
