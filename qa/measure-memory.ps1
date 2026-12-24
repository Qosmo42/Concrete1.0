param(
  [string]$Label = "baseline",
  [string[]]$ExtraArgs = @()
)

$root = "C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
Push-Location -LiteralPath $root
try {
  $env:FF_EVAL = "qa/memory-probe.js"
  $env:FF_LOG = "qa/memory-$Label.log"
  $exe = Join-Path $root "node_modules\electron\dist\electron.exe"
  $argList = @(".") + $ExtraArgs
  $proc = Start-Process -FilePath $exe -ArgumentList $argList -WorkingDirectory $root -NoNewWindow -PassThru
  Start-Sleep -Seconds 20

  $all = Get-CimInstance Win32_Process
  $ids = @([int]$proc.Id)
  for ($i = 0; $i -lt 6; $i++) {
    $children = $all | Where-Object {
      ($ids -contains [int]$_.ParentProcessId) -and ($ids -notcontains [int]$_.ProcessId)
    }
    if (-not $children) { break }
    foreach ($c in $children) { $ids += [int]$c.ProcessId }
  }

  $perf = Get-CimInstance Win32_PerfRawData_PerfProc_Process
  $rows = $all | Where-Object { $ids -contains [int]$_.ProcessId } | ForEach-Object {
    $role = if ($_.CommandLine -match '--type=([^ ]+)') { $matches[1] }
            elseif ($_.ProcessId -eq [int]$proc.Id) { 'main' }
            else { 'child' }
    $targetPid = [int]$_.ProcessId
    $px = $perf | Where-Object { [int]$_.IDProcess -eq $targetPid } | Select-Object -First 1
    [pscustomobject]@{
      Label = $Label
      Pid = $_.ProcessId
      Role = $role
      WS_MB = [math]::Round($_.WorkingSetSize / 1MB, 1)
      PrivateWS_MB = if ($px) { [math]::Round($px.WorkingSetPrivate / 1MB, 1) } else { $null }
    }
  }

  $rows | Sort-Object WS_MB -Descending | Format-Table -AutoSize
  "label=$Label extra=$($ExtraArgs -join ',') total_ws_mb=$([math]::Round((($rows | Measure-Object WS_MB -Sum).Sum),1)) total_private_ws_mb=$([math]::Round((($rows | Measure-Object PrivateWS_MB -Sum).Sum),1))"

  $proc | Wait-Process -Timeout 20 -ErrorAction SilentlyContinue
  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
}
finally {
  Remove-Item Env:FF_EVAL, Env:FF_LOG -ErrorAction SilentlyContinue
  Pop-Location
}
