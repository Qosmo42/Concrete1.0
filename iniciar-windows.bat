@echo off
setlocal
chcp 65001 >nul
rem pushd also works when the folder is on the network.
pushd "%~dp0"
title VagaXcore

echo ==================================================
echo   VagaXcore - Inicio rapido (Windows)
echo ==================================================
echo.

set "UV_CMD="
where uv >nul 2>nul && set "UV_CMD=uv"
if not defined UV_CMD if exist "%USERPROFILE%\.local\bin\uv.exe" set "UV_CMD=%USERPROFILE%\.local\bin\uv.exe"

if not defined UV_CMD (
    echo [1/3] Instalando o uv ^(gerenciador rapido de Python^)...
    powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
    if exist "%USERPROFILE%\.local\bin\uv.exe" set "UV_CMD=%USERPROFILE%\.local\bin\uv.exe"
)

if not defined UV_CMD (
    echo.
    echo Nao foi possivel localizar o uv automaticamente.
    echo Feche esta janela, abra novamente o iniciar-windows.bat ou instale manualmente em:
    echo   https://docs.astral.sh/uv/getting-started/installation/
    pause
    exit /b 1
)

echo [2/3] Preparando o ambiente local...
"%UV_CMD%" sync --inexact
if errorlevel 1 (
    echo.
    echo Erro ao preparar as dependencias. Verifique sua conexao com a internet.
    pause
    exit /b 1
)

echo [3/3] Abrindo o VagaXcore. O navegador abre quando ele estiver pronto.
echo Mantenha esta janela aberta enquanto usar o navegador.
echo Para encerrar, aperte Ctrl+C ou feche esta janela.
echo.
if not defined VAGAXCORE_NO_BROWSER set "VAGAXCORE_OPEN_BROWSER=1"

:run
set "VAGAXCORE_LAUNCHER=%TEMP%\vagaxcore-update-%RANDOM%%RANDOM%.cmd"
"%UV_CMD%" run vxcore serve %*
set "EXIT_CODE=%ERRORLEVEL%"
rem Exit code 75 means "finish the update and open again". The update replaces this file
rem while it runs, so everything until the jump must stay inside a single block.
if "%EXIT_CODE%"=="75" (
    set "VAGAXCORE_OPEN_BROWSER="
    if not exist "%VAGAXCORE_LAUNCHER%" goto lost
    call "%VAGAXCORE_LAUNCHER%"
    del "%VAGAXCORE_LAUNCHER%" >nul 2>nul
    goto run
)
rem Ctrl+C is the normal way to close it.
if "%EXIT_CODE%"=="0" exit /b 0
if "%EXIT_CODE%"=="-1073741510" exit /b 0
goto failed

:lost
echo.
echo A atualizacao nao foi concluida: o arquivo temporario dela sumiu.
echo O antivirus pode ter removido. Abra o VagaXcore de novo para continuar na versao atual.
pause
exit /b 1

:failed
echo.
echo O servidor foi encerrado com erro. Codigo: %EXIT_CODE%
pause
exit /b 1
