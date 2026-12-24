# 在 Node 里跑的纯逻辑检查（不经 Electron 渲染进程）
# 用法：.\qa\run-node.ps1 -Script r31-markdown-check.js
param(
  [Parameter(Mandatory = $true)][string]$Script,
  [string]$Log = ''
)

$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $PSScriptRoot $Script
if (-not (Test-Path -LiteralPath $target)) { throw "找不到脚本：$target" }

Push-Location $root
try {
  $env:NODE_NO_WARNINGS = '1'
  $out = & node $target 2>&1
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}

$text = ($out | Out-String).Trim()
if ($Log) {
  $logPath = if ([IO.Path]::IsPathRooted($Log)) { $Log } else { Join-Path $root $Log }
  [IO.File]::WriteAllText($logPath, $text, [Text.UTF8Encoding]::new($false))
}

$last = ($text -split "`n" | Where-Object { $_ -match '"ok"' } | Select-Object -Last 1)
if ($last) { "$Script :: $($last.Trim())" } else { "$Script :: exit=$code" }
exit $code
