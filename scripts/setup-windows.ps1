<#
.SYNOPSIS
  One-command Windows 10 setup for Sonoff Zigbee Local Home Automation.
#>
$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Sonoff Zigbee Local Automation - Windows 10 Setup" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Check prerequisites
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Node.js is not installed. Install Node.js 22 LTS first:" -ForegroundColor Red
    Write-Host "        winget install OpenJS.NodeJS.LTS" -ForegroundColor Yellow
    exit 1
}
$nodeVersion = (node -v)
Write-Host "[OK] Node.js detected: $nodeVersion" -ForegroundColor Green

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Git is not installed. Install Git first:" -ForegroundColor Red
    Write-Host "        winget install Git.Git" -ForegroundColor Yellow
    exit 1
}
Write-Host "[OK] Git detected: $(git --version)" -ForegroundColor Green

# 2. Install local controller & embedded MQTT broker dependencies
Write-Host ""
Write-Host "[1/4] Installing local controller dependencies..." -ForegroundColor Cyan
npm install

# 3. Clone & build Zigbee2MQTT natively on Windows
$z2mDir = Join-Path $RootDir "zigbee2mqtt"
Write-Host ""
if (-not (Test-Path $z2mDir)) {
    Write-Host "[2/4] Cloning Zigbee2MQTT (native Windows install)..." -ForegroundColor Cyan
    git clone --depth 1 https://github.com/Koenkk/zigbee2mqtt.git $z2mDir
} else {
    Write-Host "[2/4] Zigbee2MQTT folder already exists - skipping clone." -ForegroundColor Yellow
}

Write-Host "[3/4] Installing & building Zigbee2MQTT..." -ForegroundColor Cyan
Push-Location $z2mDir
try {
    $hasPnpm = [bool](Get-Command pnpm -ErrorAction SilentlyContinue)
    if (-not $hasPnpm) {
        Write-Host "      pnpm not found globally - using npx pnpm..." -ForegroundColor DarkGray
        npx --yes pnpm@latest install --frozen-lockfile
        npx --yes pnpm@latest run build
    } else {
        pnpm install --frozen-lockfile
        pnpm run build
    }
} finally {
    Pop-Location
}

# 4. Auto-detect Sonoff Zigbee USB Dongle and generate configuration.yaml
Write-Host ""
Write-Host "[4/4] Detecting Sonoff Zigbee USB Dongle..." -ForegroundColor Cyan
$rawJson = & "$PSScriptRoot\detect-dongle.ps1" -AsJson
$detected = @()
if ($rawJson) {
    $parsed = $rawJson | ConvertFrom-Json
    if ($parsed -is [System.Array]) { $detected = $parsed } else { $detected = @($parsed) }
}

$selectedPort = $null
$selectedAdapter = "zstack"

if ($detected.Count -gt 0) {
    $best = $detected[0]
    Write-Host ""
    $detected | Format-Table Port, Model, Adapter, Name -AutoSize
    if ($best.IsSonoff) {
        Write-Host "Auto-detected: $($best.Model) on $($best.Port) (adapter: $($best.Adapter))" -ForegroundColor Green
        $confirm = Read-Host "Press ENTER to use $($best.Port) / $($best.Adapter), or type a different COM port (e.g. COM4)"
        if ([string]::IsNullOrWhiteSpace($confirm)) {
            $selectedPort = $best.Port
            $selectedAdapter = $best.Adapter
        } else {
            $selectedPort = $confirm.Trim().ToUpper()
            $adapterIn = Read-Host "Adapter type [zstack for ZBDongle-P, ember for ZBDongle-E] (default: $($best.Adapter))"
            if (-not [string]::IsNullOrWhiteSpace($adapterIn)) { $selectedAdapter = $adapterIn.Trim().ToLower() }
        }
    } else {
        Write-Host "Could not confidently identify a Sonoff dongle automatically." -ForegroundColor Yellow
        $selectedPort = (Read-Host "Enter the COM port for your Sonoff dongle (e.g. COM3)").Trim().ToUpper()
        $adapterIn = Read-Host "Enter adapter type [zstack for ZBDongle-P, ember for ZBDongle-E] (default: zstack)"
        if (-not [string]::IsNullOrWhiteSpace($adapterIn)) { $selectedAdapter = $adapterIn.Trim().ToLower() }
    }
} else {
    Write-Host "No COM ports were found right now." -ForegroundColor Yellow
    Write-Host "Check Device Manager -> Ports (COM & LPT) and install CP210x (ZBDongle-P) or CH9102 (ZBDongle-E) drivers if needed." -ForegroundColor Yellow
    $portIn = Read-Host "Enter a COM port to pre-configure (default: COM3)"
    $selectedPort = if ([string]::IsNullOrWhiteSpace($portIn)) { "COM3" } else { $portIn.Trim().ToUpper() }
    $adapterIn = Read-Host "Adapter type [zstack for ZBDongle-P, ember for ZBDongle-E] (default: zstack)"
    if (-not [string]::IsNullOrWhiteSpace($adapterIn)) { $selectedAdapter = $adapterIn.Trim().ToLower() }
}

$z2mDataDir = Join-Path $z2mDir "data"
New-Item -ItemType Directory -Force -Path $z2mDataDir | Out-Null
$z2mConfigPath = Join-Path $z2mDataDir "configuration.yaml"

$yaml = @"
version: 4
mqtt:
  base_topic: zigbee2mqtt
  server: mqtt://127.0.0.1:1883
serial:
  port: $selectedPort
  adapter: $selectedAdapter
frontend:
  enabled: true
  port: 8080
homeassistant:
  enabled: false
advanced:
  channel: 25
  pan_id: GENERATE
  network_key: GENERATE
  log_level: info
"@

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($z2mConfigPath, $yaml, $utf8NoBom)

Write-Host ""
Write-Host "[OK] Wrote $z2mConfigPath" -ForegroundColor Green
Write-Host "     Serial Port : $selectedPort"
Write-Host "     Adapter     : $selectedAdapter"
Write-Host "     Zigbee Ch   : 25 (avoids 2.4 GHz Wi-Fi overlap)"
Write-Host ""
Write-Host "Setup complete! Double-click 'start.bat' (or run .\start.ps1) to launch." -ForegroundColor Green
Write-Host "Note: If ZBDongle-E fails to start with 'ember' on older factory firmware, change 'adapter: ember' to 'adapter: ezsp' in zigbee2mqtt\data\configuration.yaml." -ForegroundColor DarkGray
