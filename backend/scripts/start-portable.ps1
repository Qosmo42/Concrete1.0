[CmdletBinding()]
param([int]$ApiPort = 8000)

$ErrorActionPreference = 'Stop'
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$productRoot = [IO.Path]::GetFullPath((Join-Path $scriptRoot '..\..'))
$expectedName = Split-Path -Leaf $productRoot
if ($expectedName -ne 'KnowledgeVault') {
    throw 'APP_NOT_ON_LICENSED_USB'
}
$appRoot = Join-Path $productRoot 'app'
$serverRoot = Join-Path $appRoot 'server'
$workerRoot = Join-Path $appRoot 'worker'
$runtimeRoot = Join-Path $productRoot 'runtime'
$logsRoot = Join-Path $runtimeRoot 'logs'
$pidsRoot = Join-Path $runtimeRoot 'pids'
$sessionFile = Join-Path $pidsRoot 'portable-session.json'

$drive = Get-CimInstance Win32_LogicalDisk | Where-Object {
    $_.DeviceID -eq ([IO.Path]::GetPathRoot($productRoot).TrimEnd('\'))
}
if (-not $drive -or $drive.DriveType -ne 2) {
    throw 'APP_NOT_ON_LICENSED_USB'
}
if (Test-Path -LiteralPath $sessionFile) {
    throw 'PORTABLE_ALREADY_RUNNING'
}

$python = @(
    (Join-Path $serverRoot 'python\python.exe'),
    (Join-Path $serverRoot '.venv\Scripts\python.exe')
) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $python) { throw 'PORTABLE_PYTHON_MISSING' }
$clientExe = Get-ChildItem -LiteralPath (Join-Path $appRoot 'client') -Filter '*.exe' -File |
    Select-Object -First 1 -ExpandProperty FullName
if (-not $clientExe) { throw 'PORTABLE_CLIENT_MISSING' }

New-Item -ItemType Directory -Force -Path $logsRoot, $pidsRoot | Out-Null
$env:RUNTIME_MODE = 'usb_license'
$env:VAULT_STORAGE_MODE = 'usb'
$env:USB_LICENSE_PUBLIC_KEY_PATH = Join-Path $serverRoot 'config\device-public.pem'
$env:APP_MANIFEST_PUBLIC_KEY_PATH = Join-Path $serverRoot 'config\release-public.pem'
$env:BOOT_SESSION_API_URL = "http://127.0.0.1:$ApiPort"

& $python -m app.cli.portable_diagnostics --host 127.0.0.1 --port $ApiPort
if ($LASTEXITCODE -ne 0) { throw 'PORTABLE_DIAGNOSTICS_FAILED' }

$api = Start-Process -FilePath $python -ArgumentList @(
    '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', "$ApiPort"
) -WorkingDirectory $serverRoot -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $logsRoot 'backend-server.stdout.log') `
  -RedirectStandardError (Join-Path $logsRoot 'backend-server.stderr.log')

try {
    $deadline = (Get-Date).AddSeconds(30)
    do {
        try {
            $live = Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:$ApiPort/health/live" -TimeoutSec 2
            if ($live.success) { break }
        } catch {}
        Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $deadline -and -not $api.HasExited)
    if ($api.HasExited -or -not $live.success) { throw 'API_START_FAILED' }

    $credentials = Invoke-RestMethod -Method Post `
        -Uri "http://127.0.0.1:$ApiPort/api/v1/boot-sessions" `
        -ContentType 'application/json' -Body '{}'
    if (-not $credentials.success) { throw 'BOOT_SESSION_INVALID' }

    $env:KNOWLEDGE_BOOT_CREDENTIAL = $credentials.data.worker_credential
    $worker = Start-Process -FilePath $python -ArgumentList @('-m', 'app.workers') `
        -WorkingDirectory $workerRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $logsRoot 'worker.stdout.log') `
        -RedirectStandardError (Join-Path $logsRoot 'worker.stderr.log')
    Set-Content -LiteralPath (Join-Path $pidsRoot 'worker.pid') -Value $worker.Id -Encoding ascii
    Remove-Item Env:KNOWLEDGE_BOOT_CREDENTIAL

    $readyDeadline = (Get-Date).AddSeconds(30)
    do {
        try {
            $ready = Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:$ApiPort/ready" -TimeoutSec 2
            if ($ready.success) { break }
        } catch {}
        Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $readyDeadline -and -not $worker.HasExited)
    if ($worker.HasExited -or -not $ready.success) { throw 'BOOT_SESSION_REQUIRED' }

    $env:KNOWLEDGE_BOOT_CREDENTIAL = $credentials.data.client_credential
    $env:PKB_API_BASE_URL = "http://127.0.0.1:$ApiPort"
    $client = Start-Process -FilePath $clientExe -WorkingDirectory (Split-Path $clientExe -Parent) `
        -WindowStyle Hidden -PassThru
    Remove-Item Env:KNOWLEDGE_BOOT_CREDENTIAL

    $state = [ordered]@{
        format_version = 1
        api_pid = $api.Id
        worker_pid = $worker.Id
        client_pid = $client.Id
        started_at = (Get-Date).ToUniversalTime().ToString('o')
    }
    $temporaryState = Join-Path $pidsRoot '.portable-session.tmp'
    $sessionJson = $state | ConvertTo-Json -Compress
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText($temporaryState, $sessionJson, $utf8NoBom)
    Move-Item -LiteralPath $temporaryState -Destination $sessionFile
} catch {
    Remove-Item Env:KNOWLEDGE_BOOT_CREDENTIAL -ErrorAction SilentlyContinue
    foreach ($process in @($client, $worker, $api)) {
        if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force }
    }
    Remove-Item -LiteralPath (Join-Path $pidsRoot 'worker.pid') -Force -ErrorAction SilentlyContinue
    throw
}
