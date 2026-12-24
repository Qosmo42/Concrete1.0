param(
  [switch]$NoReset,
  [int]$TimeoutSec = 0
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Qa = $PSScriptRoot
$ManifestPath = Join-Path $Qa 'manifest.json'
$Fixture = Join-Path $Qa 'fixtures\smoke-store.json'
$RunEval = Join-Path $Qa 'run-eval.ps1'

if (-not (Test-Path -LiteralPath $ManifestPath)) { throw "找不到 manifest：$ManifestPath" }
if (-not (Test-Path -LiteralPath $Fixture)) { throw "找不到冒烟 fixture：$Fixture" }
if (-not (Test-Path -LiteralPath $RunEval)) { throw "找不到 run-eval.ps1：$RunEval" }

$manifest = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$tests = @($manifest.smoke)
if ($tests.Count -eq 0) { throw "manifest.smoke 为空" }

# 冒烟的生命线：跑之前和跑之后真实存档必须完全一致。
# 只靠脚本自觉不够，这里每次都用 SHA-256 + 文件大小做一次外部校验。
$RealStore = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'YanTuTomato\data\store.json'
function Get-RealStoreFingerprint {
  if (-not (Test-Path -LiteralPath $RealStore)) { return 'MISSING' }
  $item = Get-Item -LiteralPath $RealStore
  $hash = (Get-FileHash -LiteralPath $RealStore -Algorithm SHA256).Hash
  return ('{0}|{1}' -f $item.Length, $hash)
}
$realStoreBefore = Get-RealStoreFingerprint

function Reset-TestData {
  $dataDir = Join-Path $Qa 'test-data\data'
  if (Test-Path -LiteralPath $dataDir) {
    $removed = $false
    for ($i = 0; $i -lt 10; $i++) {
      try {
        Remove-Item -LiteralPath $dataDir -Recurse -Force -ErrorAction Stop
        $removed = $true
        break
      } catch {
        Start-Sleep -Milliseconds 300
      }
    }
    if (-not $removed) { throw "无法清理测试数据目录：$dataDir" }
  }
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
  Copy-Item -LiteralPath $Fixture -Destination (Join-Path $dataDir 'store.json') -Force
}

$results = @()
$index = 0
Write-Host "TomaPlan QA smoke：$($tests.Count) 项，目标 $($manifest.targetSeconds) 秒内" -ForegroundColor Cyan

foreach ($test in $tests) {
  $index++
  $name = if ($test.name) { [string]$test.name } else { [string]$test.script }
  $script = [string]$test.script
  $effectiveTimeout = if ($TimeoutSec -gt 0) { $TimeoutSec } elseif ($test.timeout) { [int]$test.timeout } else { 60 }

  if (-not $NoReset) { Reset-TestData }
  Write-Host ("[{0}/{1}] {2} ..." -f $index, $tests.Count, $name) -NoNewline

  $started = Get-Date
  $output = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $RunEval -Script $script -TimeoutSec $effectiveTimeout 2>&1
  $exitCode = $LASTEXITCODE
  $seconds = [math]::Round(((Get-Date) - $started).TotalSeconds, 1)
  $text = ($output | Out-String).Trim()
  $match = [regex]::Match($text, '(\d+)\s*/\s*(\d+)\s+ok=(\w+)')

  if ($match.Success) {
    $passed = [int]$match.Groups[1].Value
    $total = [int]$match.Groups[2].Value
    $ok = $match.Groups[3].Value -match '^(?i:true)$'
  } else {
    $passed = 0
    $total = 0
    $ok = ($exitCode -eq 0)
  }

  $results += [pscustomobject]@{
    Name = $name
    Script = $script
    Passed = $passed
    Total = $total
    Ok = $ok
    Seconds = $seconds
    ExitCode = $exitCode
  }

  if ($ok -and $exitCode -eq 0) {
    Write-Host ("  OK  {0}/{1}  {2}s" -f $passed, $total, $seconds) -ForegroundColor Green
  } else {
    Write-Host ("  FAIL  exit={0}  {1}s" -f $exitCode, $seconds) -ForegroundColor Red
    if ($text) { Write-Host $text }
  }
}

# 指纹只说明「被动过」，不能说明是谁动的：用户自己开着 App 时它每存一次盘指纹就会变。
# 因此变化时再补两道更准确的判定：存档里有没有测试数据痕迹 + 真实 App 是否正在运行。
$QaMarkers = @('qa-', 'qa_dot_tpl', 'shot-active-today', 'shot-active-tomorrow', 'smoke-store')
function Test-RealStoreHasQaMarkers {
  if (-not (Test-Path -LiteralPath $RealStore)) { return $false }
  try { $txt = [IO.File]::ReadAllText($RealStore) } catch { return $false }
  foreach ($m in $QaMarkers) { if ($txt.Contains($m)) { return $true } }
  return $false
}

$realStoreAfter = Get-RealStoreFingerprint
if ($realStoreBefore -ne $realStoreAfter) {
  Write-Host ""
  $leaked = Test-RealStoreHasQaMarkers
  $appRunning = @(Get-Process -Name 'TomaPlan' -ErrorAction SilentlyContinue).Count -gt 0
  if ($leaked) {
    Write-Host "严重：真实存档里出现了冒烟数据！" -ForegroundColor Red
    Write-Host "  路径：$RealStore"
    Write-Host "  跑前：$realStoreBefore"
    Write-Host "  跑后：$realStoreAfter"
    Write-Host "  命中测试标记：$($QaMarkers -join ', ')"
    exit 2
  }
  if ($appRunning) {
    Write-Host "提示：真实存档指纹变化，但存档里没有测试数据痕迹，且 TomaPlan 正在运行（应为用户自己的操作写盘），本次不算失败。"
    Write-Host "  路径：$RealStore" -ForegroundColor DarkGray
    Write-Host "  跑前：$realStoreBefore" -ForegroundColor DarkGray
    Write-Host "  跑后：$realStoreAfter" -ForegroundColor DarkGray
  } else {
    Write-Host "严重：冒烟改动了真实存档，且当前没有 TomaPlan 在运行，需要排查！" -ForegroundColor Red
    Write-Host "  路径：$RealStore"
    Write-Host "  跑前：$realStoreBefore"
    Write-Host "  跑后：$realStoreAfter"
    exit 2
  }
}

$failed = @($results | Where-Object { -not $_.Ok -or $_.ExitCode -ne 0 })
Write-Host ""
$results | Format-Table Name, Script, Passed, Total, Ok, Seconds -AutoSize

if ($failed.Count -gt 0) {
  Write-Host "冒烟失败：$($failed.Count)/$($results.Count)" -ForegroundColor Red
  exit 1
}

$totalSeconds = [math]::Round(($results | Measure-Object Seconds -Sum).Sum, 1)
if ($realStoreBefore -ne $realStoreAfter) {
  Write-Host "真实存档：无测试数据写入（指纹变化来自正在运行的真实 App）" -ForegroundColor DarkGray
} else {
  Write-Host "真实存档未改动：$RealStore" -ForegroundColor DarkGray
}
Write-Host "冒烟通过：$($results.Count)/$($results.Count)，总耗时 $totalSeconds 秒" -ForegroundColor Green
