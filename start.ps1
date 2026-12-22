<#
.SYNOPSIS
  Starts the local Sonoff Zigbee Automation Controller (embedded MQTT + Dashboard)
  and Zigbee2MQTT natively on Windows 10.
#>
$ErrorActionPreference = "Stop"
$RootDir = $PSScriptRoot
Set-Location $RootDir

function Wait-LocalPort {
    param([int]$Port, [int]$TimeoutSeconds = 20)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $client.Connect("127.0.0.1", $Port)
            $client.Close()
            return $true
        } catch {
            Start-Sleep -Milliseconds 400
        }
    }
    return $false
}

Write-Host "Starting Local Automation Controller (MQTT :1883 + Dashboard :3000)..." -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory $RootDir -ArgumentList @(
    "-NoExit",
    "-Command",
    "`$Host.UI.RawUI.WindowTitle = 'Sonoff Automation Controller'; node src/server.js"
)

if (-not (Wait-LocalPort -Port 1883 -TimeoutSeconds 20)) {
    Write-Host "[ERROR] Local MQTT broker did not start on port 1883." -ForegroundColor Red
    exit 1
}
Write-Host "[OK] Local MQTT broker listening on 127.0.0.1:1883" -ForegroundColor Green

$z2mDir = Join-Path $RootDir "zigbee2mqtt"
if (Test-Path $z2mDir) {
    Write-Host "Starting Zigbee2MQTT (Frontend :8080)..." -ForegroundColor Cyan
    Start-Process powershell -WorkingDirectory $z2mDir -ArgumentList @(
        "-NoExit",
        "-Command",
        "`$Host.UI.RawUI.WindowTitle = 'Zigbee2MQTT Bridge'; node index.js"
    )
} else {
    Write-Host "[WARN] 'zigbee2mqtt' folder not found. Run setup.bat first to install Zigbee2MQTT." -ForegroundColor Yellow
}

Start-Sleep -Seconds 2
Start-Process "http://localhost:3000"
Write-Host ""
Write-Host "Dashboard opened at http://localhost:3000" -ForegroundColor Green
Write-Host "Zigbee2MQTT Mesh UI at http://localhost:8080" -ForegroundColor Green
