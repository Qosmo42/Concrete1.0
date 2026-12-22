# Read-only environment check for the handwritten-conspect skill.
# Usage (PowerShell):  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\check_env.ps1
# Prints: printers (+default), WIA scanners, Python and required packages. Does NOT print or scan anything.

$ErrorActionPreference = 'SilentlyContinue'
Write-Host "== Printers =="
$printers = Get-Printer
if ($printers) {
    foreach ($p in $printers) { "{0} | default={1} | status={2} | port={3}" -f $p.Name, $p.Default, $p.PrinterStatus, $p.PortName }
} else { "no printers found" }
$def = (Get-CimInstance Win32_Printer | Where-Object { $_.Default -eq $true } | Select-Object -First 1 -ExpandProperty Name)
Write-Host "Default printer: $def"

Write-Host "`n== WIA scanners =="
try {
    $dm = New-Object -ComObject WIA.DeviceManager
    $found = $false
    foreach ($d in $dm.DeviceInfos) {
        $n = ($d.Properties | Where-Object { $_.Name -eq 'Name' }).Value
        "{0} | type={1}" -f $n, $d.Type
        $found = $true
    }
    if (-not $found) { "no WIA devices found" }
} catch { "WIA error: $($_.Exception.Message)" }

Write-Host "`n== Python =="
$cands = @()
if ($env:VIRTUAL_ENV) { $cands += (Join-Path $env:VIRTUAL_ENV 'Scripts\python.exe') }
$cands += (Join-Path (Get-Location) '.venv\Scripts\python.exe')
$cands += 'python'
$py = $null
foreach ($c in $cands) {
    if ($c -eq 'python') {
        $cmd = Get-Command python -ErrorAction SilentlyContinue
        if ($cmd) { $py = $cmd.Source; break }
    } elseif (Test-Path $c) { $py = $c; break }
}
if (-not $py) { Write-Host "python not found"; return }
& $py --version
$mods = @('PIL', 'numpy', 'cv2', 'scipy')
$missing = @()
foreach ($m in $mods) {
    & $py -c "import $m" 2>$null
    if ($LASTEXITCODE -eq 0) { "  ok: $m" } else { "  MISSING: $m"; $missing += $m }
}
if ($missing.Count -gt 0) { "Install: $py -m pip install pillow numpy opencv-python-headless scipy" }
