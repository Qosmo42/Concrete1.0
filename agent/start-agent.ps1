# Start mc-agent: kill the process holding 3008 first, then start a fresh one.
# Usage: .\start-agent.ps1
$ErrorActionPreference = 'Continue'
$dir = $PSScriptRoot

# Clean up stale listener on 3008. Without this a new process dies with
# EADDRINUSE and it looks like code changes had no effect.
$c = Get-NetTCPConnection -LocalPort 3008 -State Listen -ErrorAction SilentlyContinue
if ($c) {
  $c | ForEach-Object {
    Write-Host "killing stale agent pid $($_.OwningProcess)"
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Seconds 2
}

Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -match 'mc-agent' } |
  ForEach-Object {
    Write-Host "killing leftover node pid $($_.ProcessId)"
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }

Start-Sleep -Seconds 1
Set-Location $dir
Write-Host "starting mc-agent in $dir"
node src/index.js
