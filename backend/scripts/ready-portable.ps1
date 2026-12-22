[CmdletBinding()]
param([int]$ApiPort = 8000)

$ErrorActionPreference = 'Stop'
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$productRoot = [IO.Path]::GetFullPath((Join-Path $scriptRoot '..\..'))
$sessionFile = Join-Path $productRoot 'runtime\pids\portable-session.json'
if (-not (Test-Path -LiteralPath $sessionFile)) { throw 'PORTABLE_NOT_RUNNING' }
$state = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
foreach ($property in @('api_pid', 'worker_pid', 'client_pid')) {
    if (-not (Get-Process -Id ([int]$state.$property) -ErrorAction SilentlyContinue)) {
        throw 'PORTABLE_PROCESS_MISSING'
    }
}
$ready = Invoke-RestMethod -Method Get -Uri "http://127.0.0.1:$ApiPort/ready" -TimeoutSec 5
if (-not $ready.success) { throw 'PORTABLE_NOT_READY' }
Write-Output 'READY'
