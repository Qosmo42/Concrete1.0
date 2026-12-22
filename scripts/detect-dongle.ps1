<#
.SYNOPSIS
  Auto-detects a Sonoff Zigbee 3.0 USB Dongle (ZBDongle-P or ZBDongle-E) on Windows 10.
.DESCRIPTION
  Inspects Windows PnP COM ports using USB VID/PID and device descriptions:
    - VID_1A86&PID_55D4 (CH9102) or "V2" -> Sonoff ZBDongle-E (adapter: ember)
    - VID_10C4&PID_EA60 (CP2102N)        -> Sonoff ZBDongle-P (adapter: zstack)
#>
[CmdletBinding()]
param(
    [switch]$AsJson
)

$ports = Get-CimInstance -ClassName Win32_PnPEntity -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '\(COM(\d+)\)' } |
    ForEach-Object {
        $com = if ($_.Name -match '\((COM\d+)\)') { $Matches[1] } else { $null }
        $pnp = [string]$_.PNPDeviceID
        $name = [string]$_.Name

        $isSonoff = $false
        $model = "Unknown Serial Device"
        $adapter = "zstack"
        $score = 0

        if ($pnp -match 'VID_1A86&PID_55D4' -or $name -match 'Sonoff.*V2' -or $name -match 'ZBDongle-E') {
            $isSonoff = $true
            $model = "Sonoff ZBDongle-E (EFR32MG21)"
            $adapter = "ember"
            $score = 100
        }
        elseif ($pnp -match 'VID_10C4&PID_EA60' -or $name -match 'CP210' -or $name -match 'Sonoff') {
            $isSonoff = $true
            if ($name -match 'V2') {
                $model = "Sonoff ZBDongle-E (V2)"
                $adapter = "ember"
            } else {
                $model = "Sonoff ZBDongle-P (CC2652P / CP210x)"
                $adapter = "zstack"
            }
            $score = if ($name -match 'Sonoff') { 100 } else { 80 }
        }

        [PSCustomObject]@{
            Port      = $com
            Name      = $name
            DeviceId  = $pnp
            IsSonoff  = $isSonoff
            Model     = $model
            Adapter   = $adapter
            Score     = $score
        }
    } | Sort-Object -Property Score -Descending

if ($AsJson) {
    $ports | ConvertTo-Json -Depth 3
    exit 0
}

if (-not $ports) {
    Write-Host "No USB COM ports detected." -ForegroundColor Red
    Write-Host "If your Sonoff dongle is plugged in, install the USB-UART driver:" -ForegroundColor Yellow
    Write-Host "  - ZBDongle-P (CP210x): https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers"
    Write-Host "  - ZBDongle-E (CH9102): https://www.wch-ic.com/downloads/CH343SER_ZIP.html"
    exit 1
}

Write-Host ""
Write-Host "Detected Serial / COM Ports:" -ForegroundColor Cyan
$ports | Format-Table Port, Model, Adapter, Name -AutoSize
