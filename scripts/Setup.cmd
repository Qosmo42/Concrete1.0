@echo off
setlocal
cd /d "%~dp0.."
set PYTHONUTF8=1
if not exist ".venv\Scripts\python.exe" (
    python -c "import sys;assert sys.version_info[:2]==(3,12)" 2>nul
    if errorlevel 1 (
        py -3.12 -m venv .venv || exit /b 1
    ) else (
        python -m venv .venv || exit /b 1
    )
)
set "PATH=%CD%\.venv\Scripts;%PATH%"
python -c "import sys,platform;print(sys.version,platform.machine());assert sys.version_info[:2]==(3,12) and platform.machine().lower() in ('x86_64','amd64')" || exit /b 1
node -e "console.log(process.version);if(!process.version.startsWith('v20.19.'))process.exit(1)" || exit /b 1
python -m pip install --disable-pip-version-check --no-input -r backend/requirements-dev.txt || exit /b 1
python -m pip check || exit /b 1
call npm.cmd --prefix frontend ci --no-audit --no-fund || exit /b 1
call npm.cmd --prefix frontend run build || exit /b 1
echo Local setup complete. Run Start.cmd.
exit /b 0
