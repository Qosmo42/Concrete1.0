# Starts the Sorne panel in the background (if needed) and opens it in a frameless Edge/Chrome app window.
$ErrorActionPreference = "SilentlyContinue"
$dir  = Split-Path -Parent $PSScriptRoot
$port = if ($env:SORNE_PORT) { $env:SORNE_PORT } else { "8765" }
$url  = "http://127.0.0.1:$port/"
function Test-Panel { try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 $url).StatusCode -eq 200 } catch { $false } }
if (-not (Test-Panel)) {
  $py = Join-Path $dir ".venv\Scripts\pythonw.exe"
  Start-Process -FilePath $py -ArgumentList "`"$dir\panel.py`"" -WorkingDirectory $dir -WindowStyle Hidden
  for ($i = 0; $i -lt 30 -and -not (Test-Panel); $i++) { Start-Sleep -Seconds 1 }
}
$candidates = @(
  "$env:ProgramFiles (x86)\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe")
$browser = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($browser) { Start-Process -FilePath $browser -ArgumentList "--app=$url" } else { Start-Process $url }
