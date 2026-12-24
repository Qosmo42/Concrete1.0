<#
.SYNOPSIS
  Windows PowerShell wrapper for the Antigravity Theme Studio installer.
.EXAMPLE
  .\scripts\install.ps1
  .\scripts\install.ps1 --build
  .\scripts\install.ps1 --force
  .\scripts\install.ps1 --uninstall
#>

$ErrorActionPreference = 'Stop'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js (>= 18) is required but was not found in PATH. Install it from https://nodejs.org/'
  exit 1
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$InstallerPath = Join-Path $ScriptDir 'install.mjs'

& node $InstallerPath @args
exit $LASTEXITCODE
