[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$productRoot = [IO.Path]::GetFullPath((Join-Path $scriptRoot '..\..'))
$sessionFile = Join-Path $productRoot 'runtime\pids\portable-session.json'
if (-not (Test-Path -LiteralPath $sessionFile)) { return }
$state = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
foreach ($property in @('client_pid', 'worker_pid', 'api_pid')) {
    $processId = [int]$state.$property
    $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
    if (-not $process) { continue }
    $processPath = $process.Path
    if (-not $processPath) { throw 'PORTABLE_PROCESS_IDENTITY_UNKNOWN' }
    $resolved = [IO.Path]::GetFullPath($processPath)
    if (-not $resolved.StartsWith($productRoot, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'PORTABLE_PROCESS_IDENTITY_MISMATCH'
    }
    Stop-Process -Id $processId -Force
}
Remove-Item -LiteralPath $sessionFile -Force
$workerPidFile = Join-Path $productRoot 'runtime\pids\worker.pid'
if (Test-Path -LiteralPath $workerPidFile) { Remove-Item -LiteralPath $workerPidFile -Force }
