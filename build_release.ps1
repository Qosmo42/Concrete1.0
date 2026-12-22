$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host "[1/3] Running full offline test suite..." -ForegroundColor Cyan
python -m pytest tests -q
if ($LASTEXITCODE -ne 0) {
    Write-Host "Tests failed; aborting release packaging." -ForegroundColor Red
    exit 1
}

Write-Host "[2/3] Assembling clean release staging directory..." -ForegroundColor Cyan
$distDir = Join-Path $root "dist"
$stageDir = Join-Path $distDir "WeChat-OneBot-Bridge"
$zipPath = Join-Path $distDir "WeChat-OneBot-Bridge-Release.zip"

if (Test-Path $stageDir) { Remove-Item $stageDir -Recurse -Force }
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

$copyItems = @(
    "wechat_onebot",
    "tests",
    "README.md",
    "SPEC.md",
    "LICENSE",
    "pyproject.toml",
    "requirements.txt",
    "run_bridge.py",
    "run_gui.py",
    "run_tray.pyw",
    "start_gui.ps1",
    "start_filehelper_bridge.ps1",
    "启动管理面板.bat"
)

foreach ($item in $copyItems) {
    $src = Join-Path $root $item
    if (Test-Path $src) {
        Copy-Item $src -Destination (Join-Path $stageDir $item) -Recurse -Force
    }
}

# Remove __pycache__ and .pyc inside staging
Get-ChildItem -Path $stageDir -Recurse -Directory -Filter "__pycache__" | Remove-Item -Recurse -Force
Get-ChildItem -Path $stageDir -Recurse -File -Filter "*.pyc" | Remove-Item -Force

Write-Host "[3/3] Creating clean ZIP archive (zero personal tokens/data)..." -ForegroundColor Cyan
Compress-Archive -Path "$stageDir\*" -DestinationPath $zipPath -CompressionLevel Optimal
Remove-Item $stageDir -Recurse -Force

$sizeKB = [Math]::Round((Get-Item $zipPath).Length / 1KB, 1)
Write-Host "Release package ready: $zipPath ($sizeKB KB)" -ForegroundColor Green
