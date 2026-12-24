$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$portText = if ($env:STRUCTURE_VIEWER_PORT) { $env:STRUCTURE_VIEWER_PORT } else { '4173' }
$port = 0
if (-not [int]::TryParse($portText, [ref]$port) -or $port -lt 1024 -or $port -gt 65535) {
  throw "STRUCTURE_VIEWER_PORT must be a valid port between 1024 and 65535. Current value: $portText"
}
$base = "http://127.0.0.1:$port"
$appData = if ($env:STRUCTURE_VIEWER_DATA_DIR) { $env:STRUCTURE_VIEWER_DATA_DIR } elseif ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'CodexStructureViewer' } else { Join-Path $HOME '.local/share/CodexStructureViewer' }

try {
  $health = Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 2
  if ($health.ok -and $health.dataDirectory -eq $appData) {
    Write-Output "Structure Viewer is already running at $base"
    exit 0
  }
  if ($health.ok) { throw "Port $port is already used by another local service at $base" }
} catch {
  if ($_.Exception.Message -like 'Port * is already used*') { throw }
}

$node = Get-Command node -ErrorAction Stop
$logDirectory = Join-Path $appData 'logs'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$stdoutPath = Join-Path $logDirectory 'server.log'
$stderrPath = Join-Path $logDirectory 'server-error.log'
$serverPath = Join-Path $root 'server.mjs'
$arguments = '"{0}" --port {1}' -f $serverPath, $port
$process = Start-Process -FilePath $node.Source -ArgumentList $arguments -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru

for ($attempt = 0; $attempt -lt 40; $attempt += 1) {
  Start-Sleep -Milliseconds 250
  try {
    $health = Invoke-RestMethod -Uri "$base/api/health" -TimeoutSec 2
    if ($health.ok -and $health.dataDirectory -eq $appData) {
      Write-Output "Structure Viewer started at $base (PID $($process.Id))"
      exit 0
    }
    if ($health.ok) { throw "Port $port answered with an unexpected data directory." }
  } catch {
    if (-not $process.HasExited) { continue }
    $detail = if (Test-Path -LiteralPath $stderrPath) { Get-Content -LiteralPath $stderrPath -Raw } else { '' }
    throw "Structure Viewer exited during startup. $detail"
  }
}
throw "Structure Viewer did not become ready at $base. Check $stderrPath"
