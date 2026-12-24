$root = 'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$tests = @(
  'pages-check.js',
  'r70-cross-module-check.js',
  'r70-calendar-nav-check.js',
  'calendar-timeline-check.js',
  'r69-timer-pause-check.js',
  'r69-timeline-focus-check.js',
  'r69-challenge-catalog-check.js',
  'r71-calendar-editor-stale-check.js',
  'r71-best-streak-manual-check.js',
  'r71-challenge-nav-check.js',
  'task-edit-check.js',
  'r72-lunar-accuracy-check.js',
  'r72-lunar-calendar-ui-check.js',
  'r72-third-round-check.js',
  'r73-calendar-timeline-zoom-check.js',
  'r74-page-lifecycle-check.js',
  'challenge-center-check.js',
  'whiteboard-check.js',
  'r74-timer-restore-split-check.js',
  'r74-dialog-concurrency-check.js',
  'r75-hardening-check.js',
  'task-plan-check.js',
  'r76-lofi-fallback-check.js',
  'catalog-ui-check.js',
  'r82-countup-999-check.js'
)
$summary = @()
foreach ($name in $tests) {
  $eval = Join-Path $root ('qa\' + $name)
  $log = Join-Path $root ('qa\r74-dev-' + [IO.Path]::GetFileNameWithoutExtension($name) + '.log')
  Remove-Item -LiteralPath $log -Force -ErrorAction SilentlyContinue
  $env:FF_EVAL = $eval
  $env:FF_LOG = $log
  $p = Start-Process -FilePath $electron -ArgumentList @($root, '--hidden') -WorkingDirectory $root -PassThru -NoNewWindow
  $deadline = (Get-Date).AddSeconds(50)
  $line = $null
  while ((Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $log) {
      $line = Select-String -LiteralPath $log -Pattern 'EVAL_RESULT ' -SimpleMatch | Select-Object -Last 1
      if ($line) { break }
    }
    Start-Sleep -Milliseconds 500
  }
  if (-not $line) {
    $summary += [pscustomobject]@{ test = $name; ok = 'TIMEOUT'; errors = -1; detail = 'no EVAL_RESULT' }
  } else {
    $json = ($line.Line -replace '^.*EVAL_RESULT ', '') | ConvertFrom-Json
    $err = if ($json.errors) { $json.errors.Count } else { 0 }
    $summary += [pscustomobject]@{ test = $name; ok = [string]$json.ok; errors = $err; detail = if ($json.error) { $json.error } else { '' } }
  }
  Start-Sleep -Seconds 2
  if (-not $p.HasExited) {
    try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}
  }
}
Remove-Item Env:FF_EVAL, Env:FF_LOG -ErrorAction SilentlyContinue
$summary | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $root 'qa\r74-regression-summary.json') -Encoding utf8
$summary | Format-Table -AutoSize | Out-String | Set-Content -LiteralPath (Join-Path $root 'qa\r74-regression-summary.txt') -Encoding utf8
$summary | Format-Table -AutoSize
