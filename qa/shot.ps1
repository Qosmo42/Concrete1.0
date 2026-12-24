param(
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Shots = 'settings',
  [int]$Scroll = 0,
  [string]$ShotJs = '',
  [int]$Delay = 0,
  [int]$TimeoutSec = 60,
  [switch]$Demo,
  [ValidateSet('', 'light', 'dark')][string]$Theme = '',
  [ValidateSet('', 'auto', 'fallback', 'off')][string]$Gpu = ''
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
if ($Demo) { $env:FF_DEMO = '1'; $dataRoot = 'qa\demo-data\data' } else { $dataRoot = 'qa\capture-data\data' }
$dataDir = Join-Path $Root $dataRoot
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$storePath = Join-Path $dataDir 'store.json'
if ($Theme -and (Test-Path -LiteralPath $storePath)) {
  $obj = Get-Content -LiteralPath $storePath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($obj.settings -and $obj.settings.app) { $obj.settings.app | Add-Member -NotePropertyName theme -NotePropertyValue $Theme -Force }
  [IO.File]::WriteAllText($storePath, ($obj | ConvertTo-Json -Depth 20 -Compress), (New-Object System.Text.UTF8Encoding($false)))
}
if ($Gpu) {
  $dataDir = Join-Path $Root $dataRoot
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
  $storePath = Join-Path $dataDir 'store.json'
  if (Test-Path -LiteralPath $storePath) {
    $obj = Get-Content -LiteralPath $storePath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($Gpu -eq 'fallback') { $seedMode = 'auto' } else { $seedMode = $Gpu }
    if ($obj.settings -and $obj.settings.app) { $obj.settings.app | Add-Member -NotePropertyName gpuMode -NotePropertyValue $seedMode -Force }
    $json = $obj | ConvertTo-Json -Depth 20 -Compress
    [IO.File]::WriteAllText($storePath, $json, (New-Object System.Text.UTF8Encoding($false)))
  }
  $statePath = Join-Path $dataDir 'gpu-state.json'
  if ($Gpu -eq 'fallback') {
    $json2 = @{ softwareFallback = $true; fallbackReason = 'qa-seed'; crashCount = 0 } | ConvertTo-Json
    [IO.File]::WriteAllText($statePath, $json2, (New-Object System.Text.UTF8Encoding($false)))
  } else {
    Remove-Item -LiteralPath $statePath -Force -ErrorAction SilentlyContinue
  }
}
$env:FF_CAPTURE = $Out
$env:FF_SHOTS = $Shots
$env:FF_SHOT_SCROLL = [string]$Scroll
$env:FF_SHOT_JS = $ShotJs
$env:FF_SHOT_DELAY = [string]$Delay
$hostCrashpad = $env:CHROME_CRASHPAD_PIPE_NAME
Remove-Item Env:CHROME_CRASHPAD_PIPE_NAME -ErrorAction SilentlyContinue
$exe = Join-Path $Root 'node_modules\electron\dist\electron.exe'
$p = Start-Process -FilePath $exe -ArgumentList '.' -WorkingDirectory $Root -PassThru -NoNewWindow
$null = $p.WaitForExit($TimeoutSec * 1000)
if (-not $p.HasExited) { try { Stop-Process -Id $p.Id -Force } catch { }; Get-Process -Name electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($Root) } | Stop-Process -Force -ErrorAction SilentlyContinue }
if ($hostCrashpad) { $env:CHROME_CRASHPAD_PIPE_NAME = $hostCrashpad }
Remove-Item Env:FF_CAPTURE, Env:FF_SHOTS, Env:FF_SHOT_SCROLL, Env:FF_SHOT_JS, Env:FF_SHOT_DELAY, Env:FF_DEMO -ErrorAction SilentlyContinue
if (Test-Path -LiteralPath $Out) { "shot: $Out  $((Get-Item -LiteralPath $Out).Length) bytes" } else { "missing: $Out" }
