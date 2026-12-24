# 软著全流程技能 · Windows 一键安装
# 用法：右键“使用 PowerShell 运行”，或在仓库目录执行：
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
# 参数：-Agent auto|all|claude|codex|dsh  -Project <项目目录>  -NoDeps  -Check
param(
  [ValidateSet("auto", "all", "claude", "codex", "dsh")][string]$Agent = "auto",
  [string]$Project = "",
  [switch]$NoDeps,
  [switch]$Check
)
$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$here = $PSScriptRoot
$script = Join-Path $here "install.py"
if (-not (Test-Path $script)) { Write-Host "找不到 install.py：$script"; exit 1 }

function Find-Python {
  foreach ($name in @("python", "python3")) {
    $c = Get-Command $name -ErrorAction SilentlyContinue
    if ($c) {
      & $c.Source -c "import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)" 2>$null
      if ($LASTEXITCODE -eq 0) { return @($c.Source) }
    }
  }
  $py = Get-Command py -ErrorAction SilentlyContinue
  if ($py) {
    & $py.Source -3 -c "import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)" 2>$null
    if ($LASTEXITCODE -eq 0) { return @($py.Source, "-3") }
  }
  return @()
}

Write-Host "== 准备 Python 3.10+ =="
$pyCmd = Find-Python
if ($pyCmd.Count -eq 0) {
  $wg = Get-Command winget -ErrorAction SilentlyContinue
  if ($wg) {
    Write-Host "未找到 Python，尝试用 winget 安装 Python 3.12 …"
    winget install --id Python.Python.3.12 -e --silent --accept-package-agreements --accept-source-agreements | Out-Null
    $cands = @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "$env:LOCALAPPDATA\Programs\Python\Python313\python.exe", "$env:LOCALAPPDATA\Programs\Python\Python311\python.exe")
    foreach ($c in $cands) { if (Test-Path $c) { $pyCmd = @($c); break } }
  }
}
if ($pyCmd.Count -eq 0) {
  Write-Host "仍找不到 Python。请手动安装 Python 3.10+（https://www.python.org/downloads/ ，勾选 Add to PATH）后重新运行本脚本。"
  exit 1
}

$argList = @($script)
if ($Agent) { $argList += @("--agent", $Agent) }
if ($Project) { $argList += @("--project", $Project) }
if ($NoDeps) { $argList += "--no-deps" }
if ($Check) { $argList += "--check" }
& $pyCmd[0] @($pyCmd | Select-Object -Skip 1) @argList
exit $LASTEXITCODE
