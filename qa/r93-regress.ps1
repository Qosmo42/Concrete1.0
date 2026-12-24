$ErrorActionPreference = 'Continue'
Set-Location (Split-Path -Parent $PSScriptRoot)
$scripts = @(
  'r92-semantics-check.js',
  'r91-fairy-check.js',
  'r91-hit-check.js',
  'r91-full-check.js',
  'r90-focus-check.js',
  'r89-table-check.js',
  'r87-catalog-detail-check.js',
  'r35-four-fixes-check.js',
  'r95-seven-retry-check.js',
  'r99-modules-cycle-check.js',
  'pages-check.js'
)
$fail = 0
foreach ($s in $scripts) {
  $name = [IO.Path]::GetFileNameWithoutExtension($s)
  $log = Join-Path $PWD ("qa\r93-reg-" + $name + ".log")
  $out = & powershell -NoProfile -ExecutionPolicy Bypass -File .\qa\run-eval.ps1 -Script $s -Log $log -TimeoutSec 120 -Gpu auto 2>&1
  $code = $LASTEXITCODE
  $summary = ($out | Where-Object { $_ -match 'ok=' } | Select-Object -First 1)
  "{0}  exit={1}  {2}" -f $name, $code, $summary
  if ($code -ne 0) { $fail++; $out | Where-Object { $_ -match 'FAIL|exception' } | ForEach-Object { "    " + $_ } }
}
"SUMMARY fail=$fail / $($scripts.Count)"
