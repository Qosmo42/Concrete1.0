@echo off
setlocal
cd /d "%~dp0"
where uv.exe >nul 2>nul
if errorlevel 1 (
  echo Install uv from https://docs.astral.sh/uv/getting-started/installation/ and run this file again.
  pause
  exit /b 1
)
set "WHEEL="
for %%F in ("docxfoundry-*-py3-none-any.whl") do (
  if exist "%%~fF" (
    if defined WHEEL (
      echo Extract one DocxFoundry wheel per installation folder.
      pause
      exit /b 1
    )
    set "WHEEL=%%~fF"
  )
)
if not defined WHEEL (
  echo Extract the Studio download before running this installer.
  pause
  exit /b 1
)
uv tool install --python 3.12 "%WHEEL%[agent,desktop]"
if errorlevel 1 (
  pause
  exit /b 1
)
for /f "delims=" %%D in ('uv tool dir --bin') do "%%D\docxfoundry.exe" studio --native
if errorlevel 1 pause
