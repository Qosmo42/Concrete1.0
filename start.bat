@echo off
setlocal EnableExtensions

cd /d "%~dp0"
set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

if not defined APP_HOST set "APP_HOST=127.0.0.1"
if not defined APP_PORT set "APP_PORT=8000"
set "PROBE_HOST=%APP_HOST%"
if "%APP_HOST%"=="0.0.0.0" set "PROBE_HOST=127.0.0.1"
set "APP_URL=http://%PROBE_HOST%:%APP_PORT%"

set "RUNTIME_DIR=%PROJECT_DIR%\.runtime"
set "PID_FILE=%RUNTIME_DIR%\server.pid"
set "PORT_FILE=%RUNTIME_DIR%\server.port"
set "OUT_LOG=%RUNTIME_DIR%\server.out.log"
set "ERR_LOG=%RUNTIME_DIR%\server.err.log"

if not exist "%RUNTIME_DIR%" mkdir "%RUNTIME_DIR%"

REM --- Check if server is already running or port is occupied ---
set "PS_PID_FILE=%PID_FILE%"
set "PS_PORT_FILE=%PORT_FILE%"
set "PS_PORT=%APP_PORT%"
set "PS_PROBE_HOST=%PROBE_HOST%"
set "PS_PROJECT_DIR=%PROJECT_DIR%"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'SilentlyContinue';" ^
  "$port = [int]$env:PS_PORT;" ^
  "$url = 'http://' + $env:PS_PROBE_HOST + ':' + $port + '/api/health/';" ^
  "$listenPids = @();" ^
  "foreach ($line in (netstat -ano -p TCP)) {" ^
  "  if ($line -match (':' + $port + '\s+') -and $line -match '\bLISTENING\b' -and $line.Trim() -match '(\d+)$') {" ^
  "    $listenPids += [int]$matches[1];" ^
  "  }" ^
  "}" ^
  "$listenPids = @($listenPids | Select-Object -Unique);" ^
  "$tcpOpen = $false;" ^
  "try { $tc = New-Object System.Net.Sockets.TcpClient; $ar = $tc.BeginConnect($env:PS_PROBE_HOST, $port, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(500, $false) -and $tc.Connected) { $tcpOpen = $true }; $tc.Close() } catch {}" ^
  "if (Test-Path $env:PS_PID_FILE) {" ^
  "  $savedPids = @((Get-Content $env:PS_PID_FILE) | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [int]$_ });" ^
  "  $alivePython = @($savedPids | Where-Object { $p = Get-Process -Id $_; $p -and $p.ProcessName -like 'python*' });" ^
  "  if ($alivePython.Count -gt 0 -and ($tcpOpen -or $listenPids.Count -gt 0)) {" ^
  "    Write-Host ('[INFO] Application is already running (PID: ' + $alivePython[0] + ') at http://' + $env:PS_PROBE_HOST + ':' + $port + '/');" ^
  "    exit 10;" ^
  "  }" ^
  "  Remove-Item $env:PS_PID_FILE -Force;" ^
  "}" ^
  "if ($listenPids.Count -gt 0 -or $tcpOpen) {" ^
  "  $isNova = $false;" ^
  "  try {" ^
  "    $req = [System.Net.HttpWebRequest]::Create($url);" ^
  "    $req.Method = 'GET'; $req.Timeout = 2000; $req.Proxy = $null;" ^
  "    $resp = $req.GetResponse();" ^
  "    $sr = New-Object System.IO.StreamReader($resp.GetResponseStream());" ^
  "    $html = $sr.ReadToEnd(); $sr.Close(); $resp.Close();" ^
  "    if ($html -match 'dataset_version') { $isNova = $true }" ^
  "  } catch {}" ^
  "  if ($isNova -and $listenPids.Count -gt 0) {" ^
  "    $ownerPid = $listenPids[0];" ^
  "    Set-Content -Path $env:PS_PID_FILE -Value $ownerPid -Encoding ascii;" ^
  "    Set-Content -Path $env:PS_PORT_FILE -Value $port -Encoding ascii;" ^
  "    Write-Host ('[INFO] Application is already running (PID: ' + $ownerPid + ') at http://' + $env:PS_PROBE_HOST + ':' + $port + '/');" ^
  "    exit 10;" ^
  "  }" ^
  "  if ($isNova) {" ^
  "    Write-Host ('[INFO] Application is already running at http://' + $env:PS_PROBE_HOST + ':' + $port + '/');" ^
  "    exit 10;" ^
  "  }" ^
  "  if ($listenPids.Count -gt 0) {" ^
  "    $ownerPid = $listenPids[0];" ^
  "    $proc = Get-Process -Id $ownerPid;" ^
  "    $pname = if ($proc) { $proc.ProcessName } else { 'unknown' };" ^
  "    Write-Host ('[ERROR] Port ' + $port + ' is already in use by PID ' + $ownerPid + ' (' + $pname + ').');" ^
  "  } else {" ^
  "    Write-Host ('[ERROR] Port ' + $port + ' is already in use by another process.');" ^
  "  }" ^
  "  Write-Host '        Set APP_PORT=8001 before running start.bat or stop the conflicting process.';" ^
  "  exit 20;" ^
  "}" ^
  "exit 0"

set "CHECK_RC=%ERRORLEVEL%"
if "%CHECK_RC%"=="10" goto :already_running
if "%CHECK_RC%"=="20" exit /b 1

REM --- Locate Python interpreter ---
set "PYTHON_EXE="

if exist "%PROJECT_DIR%\venv\Scripts\python.exe" (
    set "PYTHON_EXE=%PROJECT_DIR%\venv\Scripts\python.exe"
    goto :python_found
)
if exist "%PROJECT_DIR%\.venv\Scripts\python.exe" (
    set "PYTHON_EXE=%PROJECT_DIR%\.venv\Scripts\python.exe"
    goto :python_found
)

for %%V in (-3.13 -3.12 -3.11 -3) do (
    if not defined PYTHON_EXE (
        for /f "delims=" %%P in ('py %%V -c "import sys; assert sys.version_info >= (3, 10); print(sys.executable)" 2^>nul') do (
            set "PYTHON_EXE=%%P"
        )
    )
)

if not defined PYTHON_EXE (
    for /f "delims=" %%P in ('python -c "import sys; assert sys.version_info >= (3, 10); print(sys.executable)" 2^>nul') do (
        set "PYTHON_EXE=%%P"
    )
)

if not defined PYTHON_EXE (
    echo [ERROR] Python 3.10+ was not found. Please install Python 3.11-3.13 and try again.
    exit /b 1
)

REM --- Create local venv if system Python does not have project dependencies ---
"%PYTHON_EXE%" -c "import django, whitenoise, openpyxl, reportlab" >nul 2>&1
if errorlevel 1 (
    echo [INFO] Creating virtual environment in "%PROJECT_DIR%\venv" ...
    "%PYTHON_EXE%" -m venv --system-site-packages "%PROJECT_DIR%\venv"
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        exit /b 1
    )
    set "PYTHON_EXE=%PROJECT_DIR%\venv\Scripts\python.exe"
)

:python_found
echo [INFO] Using Python: %PYTHON_EXE%

REM --- Ensure required Python packages are installed ---
"%PYTHON_EXE%" -c "import django, whitenoise, dotenv, pandas, numpy, sklearn, xgboost, joblib, openpyxl, plotly, reportlab" >nul 2>&1
if errorlevel 1 (
    echo [INFO] Installing missing Python dependencies ...
    "%PYTHON_EXE%" -m pip install --disable-pip-version-check "django>=5.2,<6.0" "whitenoise>=6.6" "python-dotenv>=1.0" "pandas>=2.2" "numpy>=1.26" "scikit-learn>=1.4" "xgboost>=2.0" "joblib>=1.3" "openpyxl>=3.1" "plotly>=5.20" "reportlab>=4.0" "google-genai>=1.0"
    if errorlevel 1 (
        echo [ERROR] Failed to install required Python dependencies.
        exit /b 1
    )
)

REM --- Create .env from .env.example if missing ---
if not exist "%PROJECT_DIR%\.env" (
    if exist "%PROJECT_DIR%\.env.example" (
        copy /Y "%PROJECT_DIR%\.env.example" "%PROJECT_DIR%\.env" >nul
        echo [INFO] Created .env from .env.example.
    )
)

REM --- Run Django migrations and ensure database indexes ---
echo [INFO] Running database migrations and index checks ...
"%PYTHON_EXE%" manage.py migrate --noinput
if errorlevel 1 (
    echo [ERROR] Database migration failed.
    exit /b 1
)

REM --- Start Django server in background and wait until ready ---
echo [INFO] Starting Nova Analytics server on %APP_URL% ...
set "PYTHONUNBUFFERED=1"
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
set "PS_PYTHON=%PYTHON_EXE%"
set "PS_BIND=%APP_HOST%:%APP_PORT%"
set "PS_OUT_LOG=%OUT_LOG%"
set "PS_ERR_LOG=%ERR_LOG%"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'SilentlyContinue';" ^
  "$port = [int]$env:PS_PORT;" ^
  "$beforePids = @(Get-Process -Name 'python*' | Select-Object -ExpandProperty Id);" ^
  "$p = Start-Process -FilePath $env:PS_PYTHON -ArgumentList '-u','manage.py','runserver',$env:PS_BIND,'--noreload' -WorkingDirectory $env:PS_PROJECT_DIR -WindowStyle Hidden -RedirectStandardOutput $env:PS_OUT_LOG -RedirectStandardError $env:PS_ERR_LOG -PassThru;" ^
  "if (-not $p) { Write-Host '[ERROR] Failed to launch server process.'; exit 1 }" ^
  "$serverPid = [int]$p.Id;" ^
  "Set-Content -Path $env:PS_PID_FILE -Value $serverPid -Encoding ascii;" ^
  "Set-Content -Path $env:PS_PORT_FILE -Value $port -Encoding ascii;" ^
  "$url = 'http://' + $env:PS_PROBE_HOST + ':' + $port + '/api/health/';" ^
  "$deadline = (Get-Date).AddSeconds(30);" ^
  "$ready = $false;" ^
  "while ((Get-Date) -lt $deadline) {" ^
  "  $proc = Get-Process -Id $serverPid;" ^
  "  if (-not $proc) {" ^
  "    Write-Host '[ERROR] Server process exited unexpectedly during startup.';" ^
  "    if (Test-Path $env:PS_ERR_LOG) { Get-Content $env:PS_ERR_LOG -Tail 30 | Write-Host };" ^
  "    if (Test-Path $env:PS_OUT_LOG) { Get-Content $env:PS_OUT_LOG -Tail 20 | Write-Host };" ^
  "    Remove-Item $env:PS_PID_FILE,$env:PS_PORT_FILE -Force;" ^
  "    exit 1;" ^
  "  }" ^
  "  try {" ^
  "    $req = [System.Net.HttpWebRequest]::Create($url);" ^
  "    $req.Method = 'GET'; $req.Timeout = 2000; $req.Proxy = $null;" ^
  "    $resp = $req.GetResponse();" ^
  "    $code = [int]$resp.StatusCode;" ^
  "    $resp.Close();" ^
  "    if ($code -ge 200 -and $code -lt 400) { $ready = $true; break }" ^
  "  } catch {}" ^
  "  Start-Sleep -Milliseconds 500;" ^
  "}" ^
  "$tracked = New-Object System.Collections.Generic.HashSet[int];" ^
  "[void]$tracked.Add($serverPid);" ^
  "foreach ($np in (Get-Process -Name 'python*' | Select-Object -ExpandProperty Id)) {" ^
  "  if ($beforePids -notcontains $np) { [void]$tracked.Add([int]$np) }" ^
  "}" ^
  "foreach ($line in (netstat -ano -p TCP)) {" ^
  "  if ($line -match (':' + $port + '\s+') -and $line -match '\bLISTENING\b' -and $line.Trim() -match '(\d+)$') {" ^
  "    [void]$tracked.Add([int]$matches[1]);" ^
  "  }" ^
  "}" ^
  "if (-not $ready) {" ^
  "  Write-Host '[ERROR] Server did not become ready within 30 seconds.';" ^
  "  if (Test-Path $env:PS_ERR_LOG) { Get-Content $env:PS_ERR_LOG -Tail 30 | Write-Host };" ^
  "  if (Test-Path $env:PS_OUT_LOG) { Get-Content $env:PS_OUT_LOG -Tail 20 | Write-Host };" ^
  "  foreach ($tp in $tracked) { $pr = Get-Process -Id $tp; if ($pr -and $pr.ProcessName -like 'python*') { Stop-Process -Id $tp -Force } };" ^
  "  Remove-Item $env:PS_PID_FILE,$env:PS_PORT_FILE -Force;" ^
  "  exit 1;" ^
  "}" ^
  "Set-Content -Path $env:PS_PID_FILE -Value (@($tracked) -join [Environment]::NewLine) -Encoding ascii;" ^
  "Write-Host ('[OK] Application is running (PID: ' + (@($tracked) -join ', ') + ') at http://' + $env:PS_PROBE_HOST + ':' + $port + '/');" ^
  "exit 0"

if errorlevel 1 exit /b 1

echo [INFO] Logs: "%OUT_LOG%" and "%ERR_LOG%"
echo [INFO] Run stop.bat to stop the application.

if /i not "%NO_BROWSER%"=="1" start "" "%APP_URL%"
exit /b 0

:already_running
if /i not "%NO_BROWSER%"=="1" start "" "%APP_URL%"
exit /b 0
