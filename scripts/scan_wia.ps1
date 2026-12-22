param(
    [Parameter(Mandatory = $true)][string]$Out,
    [int]$Dpi = 300,
    [string]$DeviceMatch = 'Pantum M6500*'
)
# Scan one page from a WIA flatbed scanner to a BMP file (300 dpi: 2550x3510 px = 216x297 mm; 600 dpi: 5100x7020 px).
# Example: powershell -File scan_wia.ps1 -Out C:\project\scans\form_01_raw.bmp -Dpi 600
$dm = New-Object -ComObject WIA.DeviceManager
$di = $null
foreach ($d in $dm.DeviceInfos) {
    $n = ($d.Properties | Where-Object { $_.Name -eq 'Name' }).Value
    if ($n -like $DeviceMatch) { $di = $d; break }
}
if (-not $di) { throw "WIA scanner matching '$DeviceMatch' not found" }
$dev = $di.Connect()
$item = $dev.Items.Item(1)
$item.Properties.Item('Horizontal Resolution').Value = $Dpi
$item.Properties.Item('Vertical Resolution').Value = $Dpi
if (-not (Test-Path (Split-Path -Parent $Out))) { New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Out) | Out-Null }
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$img = $item.Transfer('{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}')
$img.SaveFile($Out)
$sw.Stop()
Write-Output ("Saved: $Out (" + (Get-Item $Out).Length + " bytes) in " + [math]::Round($sw.Elapsed.TotalSeconds, 1) + " s")
