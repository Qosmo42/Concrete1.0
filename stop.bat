@echo off
setlocal EnableExtensions

cd /d "%~dp0"
set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

if not defined APP_HOST set "APP_HOST=127.0.0.1"
set "PROBE_HOST=%APP_HOST%"
if "%APP_HOST%"=="0.0.0.0" set "PROBE_HOST=127.0.0.1"

set "RUNTIME_DIR=%PROJECT_DIR%\.runtime"
set "PID_FILE=%RUNTIME_DIR%\server.pid"
set "PORT_FILE=%RUNTIME_DIR%\server.port"

if not defined APP_PORT (
    if exist "%PORT_FILE%" (
        for /f "usebackq delims=" %%P in ("%PORT_FILE%") do set "APP_PORT=%%P"
    )
)
if not defined APP_PORT set "APP_PORT=8000"

set "PS_PID_FILE=%PID_FILE%"
set "PS_PORT_FILE=%PORT_FILE%"
set "PS_PORT=%APP_PORT%"
set "PS_PROBE_HOST=%PROBE_HOST%"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'SilentlyContinue';" ^
  "$port = [int]$env:PS_PORT;" ^
  "$targets = New-Object System.Collections.Generic.HashSet[int];" ^
  "if (Test-Path $env:PS_PID_FILE) {" ^
  "  foreach ($line in (Get-Content $env:PS_PID_FILE)) {" ^
  "    $raw = $line.Trim();" ^
  "    if ($raw -match '^\d+$') {" ^
  "      $savedPid = [int]$raw;" ^
  "      $p = Get-Process -Id $savedPid;" ^
  "      if ($p -and $p.ProcessName -like 'python*') { [void]$targets.Add($savedPid) }" ^
  "    }" ^
  "  }" ^
  "}" ^
  "foreach ($line in (netstat -ano -p TCP)) {" ^
  "  if ($line -match (':' + $port + '\s+') -and $line -match '\bLISTENING\b' -and $line.Trim() -match '(\d+)$') {" ^
  "    $opid = [int]$matches[1];" ^
  "    $p = Get-Process -Id $opid;" ^
  "    if ($p -and $p.ProcessName -like 'python*') { [void]$targets.Add($opid) }" ^
  "  }" ^
  "}" ^
  "if ($targets.Count -eq 0) {" ^
  "  Remove-Item $env:PS_PID_FILE,$env:PS_PORT_FILE -Force;" ^
  "  Write-Host '[INFO] Application is not currently running.';" ^
  "  exit 0;" ^
  "}" ^
  "foreach ($tpid in $targets) {" ^
  "  if (Get-Process -Id $tpid) {" ^
  "    Write-Host ('[INFO] Stopping application process (PID: ' + $tpid + ')...');" ^
  "    Stop-Process -Id $tpid -Force;" ^
  "  }" ^
  "}" ^
  "$deadline = (Get-Date).AddSeconds(8);" ^
  "$stillAlive = $true;" ^
  "while ((Get-Date) -lt $deadline) {" ^
  "  $alive = @();" ^
  "  foreach ($tpid in $targets) { if (Get-Process -Id $tpid) { $alive += $tpid } }" ^
  "  $listening = $false;" ^
  "  foreach ($line in (netstat -ano -p TCP)) {" ^
  "    if ($line -match (':' + $port + '\s+') -and $line -match '\bLISTENING\b') { $listening = $true; break }" ^
  "  }" ^
  "  $tcpOpen = $false;" ^
  "  try { $tc = New-Object System.Net.Sockets.TcpClient; $ar = $tc.BeginConnect($env:PS_PROBE_HOST, $port, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(250, $false) -and $tc.Connected) { $tcpOpen = $true }; $tc.Close() } catch {}" ^
  "  if ($alive.Count -eq 0 -and -not $listening -and -not $tcpOpen) { $stillAlive = $false; break }" ^
  "  Start-Sleep -Milliseconds 250;" ^
  "}" ^
  "Remove-Item $env:PS_PID_FILE,$env:PS_PORT_FILE -Force;" ^
  "if ($stillAlive) {" ^
  "  Write-Host '[ERROR] Application process or port did not stop cleanly.';" ^
  "  exit 1;" ^
  "}" ^
  "Write-Host '[OK] Application stopped successfully.';" ^
  "exit 0"

exit /b %ERRORLEVEL%
