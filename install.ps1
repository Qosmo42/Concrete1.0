# Installs Sorne on Windows 10/11. Usage (PowerShell):  .\install.ps1 [-Startup]
# EXPERIMENTAL: written for Windows but not yet tested on a real Windows machine.
param([switch]$Startup)
$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $dir
function Need($cmd, $wingetId) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    if (Get-Command winget -ErrorAction SilentlyContinue) { Write-Host "Installing $cmd via winget…"; winget install --id $wingetId -e --accept-source-agreements --accept-package-agreements }
    else { throw "$cmd is required. Install it and re-run." }
  }
}
Need git Git.Git
$py = $null
foreach ($c in @("py -3.12","py -3.11","py -3.10","python")) { try { $v = & cmd /c "$c --version 2>&1"; if ($v -match "Python 3\.(1[0-9])") { $py = $c; break } } catch {} }
if (-not $py) { Need python Python.Python.3.12; $py = "python" }
if (-not (Test-Path ".venv")) { & cmd /c "$py -m venv .venv" }
& ".venv\Scripts\python.exe" -m pip install --quiet --upgrade pip anthropic keyring
# Shortcuts (Desktop + Start Menu) with the Sorne icon
$ws = New-Object -ComObject WScript.Shell
function Make-Shortcut($path) {
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
  $s = $ws.CreateShortcut($path); $s.TargetPath = Join-Path $dir "sorne.cmd"; $s.WorkingDirectory = $dir
  $s.IconLocation = Join-Path $dir "app\sorne.ico"; $s.WindowStyle = 7; $s.Description = "Sorne"; $s.Save()
}
Make-Shortcut (Join-Path ([Environment]::GetFolderPath("Desktop")) "Sorne.lnk")
Make-Shortcut (Join-Path ([Environment]::GetFolderPath("Programs")) "Sorne.lnk")
if ($Startup) {   # start the panel in the background at login
  $s = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Startup")) "Sorne panel.lnk"))
  $s.TargetPath = Join-Path $dir ".venv\Scripts\pythonw.exe"; $s.Arguments = "`"$dir\panel.py`""; $s.WorkingDirectory = $dir; $s.WindowStyle = 7; $s.Save()
}
Write-Host "`nInstalled. Launch 'Sorne' from the Desktop or Start Menu — the setup window asks for your Anthropic key and GitHub token."
