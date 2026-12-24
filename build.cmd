@rem SPDX-License-Identifier: AGPL-3.0-only
@echo off
setlocal
cd /d "%~dp0"
if not defined GLIMMER_VENV set "GLIMMER_VENV=%~dp0.venv"
if not defined CUDA_PATH (
  echo Set CUDA_PATH to the CUDA 12.8 toolkit.
  exit /b 1
)
if not defined VSCMD_VER (
  if not defined GLIMMER_VS for /f "usebackq tokens=*" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -version 17 -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "GLIMMER_VS=%%i"
  if not defined GLIMMER_VS (
    echo Run from an x64 Native Tools prompt for Visual Studio 2022.
    exit /b 1
  )
)
if not defined VSCMD_VER call "%GLIMMER_VS%\VC\Auxiliary\Build\vcvars64.bat" >nul
where cl.exe >nul || exit /b 1
set "DISTUTILS_USE_SDK=1"
set "CUDA_HOME=%CUDA_PATH%"
set "PATH=%CUDA_PATH%\bin;%GLIMMER_VENV%\Scripts;%PATH%"
set "PYTHONUTF8=1"
if not defined TORCH_CUDA_ARCH_LIST set "TORCH_CUDA_ARCH_LIST=12.0"
if not defined MAX_JOBS set "MAX_JOBS=4"
set "_CL_=/utf-8 /bigobj /GL-"
"%GLIMMER_VENV%\Scripts\python.exe" -B tools\build.py %*
exit /b %ERRORLEVEL%
