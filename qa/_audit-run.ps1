param([string[]]$Scripts, [string]$Tag = 'audit', [int]$TimeoutSec = 150)
$ErrorActionPreference = 'Continue'
$root = 'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
Set-Location $root
foreach ($s in $Scripts) {
  Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 2
  $log = "qa\_$Tag-" + [IO.Path]::GetFileNameWithoutExtension($s) + ".log"
  $err = $null
  try { & .\qa\run-eval.ps1 -Script $s -Log $log -TimeoutSec $TimeoutSec 2>&1 | Out-Null } catch { $err = $_.Exception.Message }
  $line = Select-String -Path $log -Pattern 'EVAL_RESULT' -ErrorAction SilentlyContinue | Select-Object -Last 1
  if (-not $line) { "[$s] NO RESULT :: $err"; continue }
  $json = $line.Line.Substring($line.Line.IndexOf('EVAL_RESULT ') + 12)
  try {
    $o = $json | ConvertFrom-Json
    $checks = @()
    if ($o.checks) { $checks = $o.checks }
    $fails = @()
    foreach ($c in $checks) {
      $pass = $null
      if ($null -ne $c.pass) { $pass = $c.pass } elseif ($null -ne $c.ok) { $pass = $c.ok }
      if ($pass -eq $false) { $fails += $c.name }
    }
    $n = $checks.Count
    $oktxt = if ($null -ne $o.ok) { "ok=$($o.ok)" } else { '' }
    if ($fails.Count -gt 0) { "[$s] $oktxt checks=$n FAIL: " + ($fails -join ',') }
    else { "[$s] $oktxt checks=$n 全部通过" }
  } catch {
    "[$s] 解析失败: $json"
  }
}
