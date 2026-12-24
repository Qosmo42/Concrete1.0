# Installs a Deciplain installer silently on a clean Windows machine (CI), checks the Start-menu entry, runs the
# package smoke test with the installed Python, installs again over the running copy (an update), uninstalls while the
# server runs, and checks that the application, its processes and its sandbox profiles are gone and the user's data
# is kept. Used by build.yml (unsigned) and release.yml (signed). Exit code 0 only when every step passed.
#
#   pwsh packaging/windows/install_test.ps1 -Setup dist\Deciplain-...-setup.exe [-Report installed_smoke.json]
param(
  [Parameter(Mandatory = $true)][string]$Setup,
  [string]$Report = "installed_smoke.json"
)
$ErrorActionPreference = "Stop"
$inst = "$env:LOCALAPPDATA\Programs\Deciplain"

function Show-Diagnostics([string]$log) {
  # What is still running with a window, and the end of the setup log: enough to see a hidden prompt or a hang.
  Get-Process | Where-Object { $_.MainWindowTitle } | Format-Table Id, ProcessName, MainWindowTitle -AutoSize | Out-String | Write-Host
  if ($log -and (Test-Path $log)) { Get-Content $log -Tail 40 | Write-Host }
}

# Wait for the setup program itself only ("-Wait" would also wait for programs it starts afterwards).
$p = Start-Process $Setup -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/LOG=install.log' -PassThru
if (-not $p.WaitForExit(300000)) { Show-Diagnostics "install.log"; throw "the installer did not finish" }
if ($p.ExitCode -ne 0) { throw "installer exit code $($p.ExitCode)" }
$menu = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs"
if (-not (Get-ChildItem $menu -Recurse -Filter "Deciplain.lnk" -ErrorAction SilentlyContinue)) {
  Get-ChildItem $menu -Recurse | Select-Object -ExpandProperty FullName | Write-Host
  throw "Start-menu entry missing"
}

python -B packaging/common/smoke_test.py --python "$inst\runtime\python.exe" --app "$inst\app" --report $Report
if ($LASTEXITCODE -ne 0) { throw "installed smoke test failed" }

$py = "$inst\runtime\python.exe"
function Start-Deciplain() {
  # The server and Deciplain's own window, as the Start-menu entry opens them. The window runs from the installed
  # files, so an update or uninstall that did not close it would fail on files in use.
  Push-Location "$inst\app"
  & $py -I -X utf8 -m backend.orchestrator_launcher --window app | Out-Null
  $rc = $LASTEXITCODE
  Pop-Location
  if ($rc -ne 0) { throw "the installed Deciplain did not start with its window (exit $rc)" }
  if (-not (Get-WindowProcess)) { throw "Deciplain's window is not open" }
}
function Get-WindowProcess() {
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*backend.desktop_window*" -and $_.CommandLine -notlike "*Get-CimInstance*" }
}
function Test-Running() {
  Push-Location "$inst\app"
  $out = & $py -I -X utf8 -m backend.orchestrator_launcher --status 2>$null | Out-String
  Pop-Location
  return ($out -match '"running":\s*true')
}

# Update over a running copy: the installer must stop the server first, replace every file and keep the data.
Start-Deciplain
if (-not (Test-Running)) { throw "the server did not report running before the update" }
$marker = "$env:LOCALAPPDATA\Deciplain\state\x5_update_marker.txt"
Set-Content -Path $marker -Value "kept across update and uninstall"
$p = Start-Process $Setup -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/LOG=update.log' -PassThru
if (-not $p.WaitForExit(300000)) { Show-Diagnostics "update.log"; throw "the update did not finish" }
if ($p.ExitCode -ne 0) { Show-Diagnostics "update.log"; throw "update exit code $($p.ExitCode)" }
if (Test-Running) { throw "the server from before the update is still running" }
if (Get-WindowProcess) { throw "the window from before the update is still open" }
python -B packaging/common/smoke_test.py --python "$inst\runtime\python.exe" --app "$inst\app" --report updated_smoke.json
if ($LASTEXITCODE -ne 0) { throw "smoke test after the update failed" }
if (-not (Test-Path $marker)) { throw "user data was lost in the update" }
"Update over a running copy passed: window closed, server stopped, files replaced, smoke test passed, data kept."

# Uninstall while the server runs and the window is open.
Start-Deciplain

function Show-State([string]$when) {
  Write-Host "--- Deciplain data folder $when ($env:LOCALAPPDATA\Deciplain):"
  Get-ChildItem "$env:LOCALAPPDATA\Deciplain" -Force -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName | Write-Host
}
# Where the installed copy keeps its data, in its own words (state folder from diagnostics), before uninstalling.
& "$inst\runtime\python.exe" -I -X utf8 -m backend.doctor --json --no-version-probe 2>$null | Select-String -Pattern 'state' | Select-Object -First 5 | Write-Host
Show-State "before uninstall"
$unins = (Get-ChildItem "$inst\unins*.exe" | Select-Object -First 1).FullName
$u = Start-Process $unins -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=$PWD\uninstall.log" -PassThru
if (-not $u.WaitForExit(300000)) { Show-Diagnostics "uninstall.log"; throw "the uninstaller did not finish" }
# The uninstaller hands over to a temporary copy of itself; wait until the files are really gone.
$deadline = (Get-Date).AddMinutes(3)
while ((Test-Path "$inst\app") -and ((Get-Date) -lt $deadline)) { Start-Sleep -Seconds 3 }
if (Test-Path "$inst\app") { throw "application files left after uninstall" }
Show-State "after uninstall"
if (-not (Test-Path "$env:LOCALAPPDATA\Deciplain\state")) { throw "user data was not kept" }
if (-not (Test-Path $marker)) { throw "user data was not kept (marker missing)" }
$left = Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($inst, [StringComparison]::OrdinalIgnoreCase) }
if ($left) { $left | Format-Table Id, Path | Out-String | Write-Host; throw "Deciplain processes still running after uninstall" }
$maps = "HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppContainer\Mappings"
$profiles = Get-ChildItem $maps -ErrorAction SilentlyContinue | ForEach-Object { (Get-ItemProperty $_.PSPath).Moniker } |
  Where-Object { $_ -like "Deciplain.Sandbox.*" }
if ($profiles) { throw "sandbox profiles left after uninstall: $profiles" }
"Installer round trip passed: install, Start menu, smoke test, update over a running copy, uninstall while running, no process or sandbox profile left, data kept."
