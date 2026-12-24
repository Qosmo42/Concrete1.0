param(
  [string]$Pkg = 'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\dist\TomaPlan-win32-x64-20261123-74'
)
$ErrorActionPreference = 'Stop'
$Pkg = [IO.Path]::GetFullPath($Pkg)
$Root = Split-Path -Parent (Split-Path -Parent $Pkg)
$Qa = Join-Path $Root 'qa'
$Exe = Join-Path $Pkg 'TomaPlan.exe'
if (-not (Test-Path -LiteralPath $Exe)) { throw "找不到发布包 exe：$Exe" }
$pkgJsonPath = Join-Path $Pkg 'resources\app\package.json'
$pkgJson = Get-Content -LiteralPath $pkgJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
$gate = Join-Path $Qa 'r75-release-gate'
Remove-Item -LiteralPath $gate -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $gate | Out-Null
$debugBefore = Test-Path -LiteralPath (Join-Path $Pkg 'debug.log')
$marker = Join-Path $gate 'marker.js'
Set-Content -LiteralPath $marker -Value "(()=>({ok:false,error:'RELEASE_EVAL_ESCAPED'}))()" -Encoding utf8
$log = Join-Path $gate 'gate.log'
$png = Join-Path $gate 'gate.png'
$mini = Join-Path $gate 'mini.png'
$pngOut = Join-Path $gate 'out.png'
$import = Join-Path $gate 'import.json'
$pick = Join-Path $gate 'pick.png'
$userData = Join-Path $gate 'userdata'
$env:FF_EVAL = $marker
$env:FF_LOG = $log
$env:FF_CAPTURE = $png
$env:FF_MINI_SHOT = $mini
$env:FF_PNG_OUT = $pngOut
$env:FF_IMPORT_PATH = $import
$env:FF_PICK_IMAGE = $pick
$env:FF_QA = '1'
# 当前办公宿主注入了 crashpad 管道；测试子进程若继承它，会在包根写 debug.log。
# 清掉后再启动，模拟用户双击的真实环境，避免把宿主噪声算成发布包行为。
$hostCrashpad = $env:CHROME_CRASHPAD_PIPE_NAME
Remove-Item Env:CHROME_CRASHPAD_PIPE_NAME -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $Exe -ArgumentList @('--hidden', ('--user-data-dir=' + $userData)) -WorkingDirectory $Pkg -PassThru -NoNewWindow
Start-Sleep -Seconds 12
$ran = -not $p.HasExited
if ($ran) {
  try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}
} else {
  Get-Process -Name TomaPlan -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($Pkg) } | Stop-Process -Force -ErrorAction SilentlyContinue
}
if ($hostCrashpad) { $env:CHROME_CRASHPAD_PIPE_NAME = $hostCrashpad }
Remove-Item Env:FF_EVAL, Env:FF_LOG, Env:FF_CAPTURE, Env:FF_MINI_SHOT, Env:FF_PNG_OUT, Env:FF_IMPORT_PATH, Env:FF_PICK_IMAGE, Env:FF_QA -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
$createdByLaunch = @()
foreach ($f in @($log, $png, $mini, $pngOut, $import, $pick)) {
  if (Test-Path -LiteralPath $f) { $createdByLaunch += [IO.Path]::GetFileName($f) }
}
$userdataCreated = Test-Path -LiteralPath $userData
$debugAfter = Test-Path -LiteralPath (Join-Path $Pkg 'debug.log')
$debugPath = Join-Path $Pkg 'debug.log'
if (-not $debugBefore -and $debugAfter) { Remove-Item -LiteralPath $debugPath -Force -ErrorAction SilentlyContinue }
$checks = [ordered]@{
  packageBuildChannel = $pkgJson.buildChannel
  processStarted = $ran
  userDataCreated = $userdataCreated
  evalLog = Test-Path -LiteralPath $log
  capturePng = Test-Path -LiteralPath $png
  miniShotPng = Test-Path -LiteralPath $mini
  pngOut = Test-Path -LiteralPath $pngOut
  importPath = Test-Path -LiteralPath $import
  pickImage = Test-Path -LiteralPath $pick
  debugLogCreatedByGate = ($debugAfter -and -not $debugBefore)
  artifactsCreated = $createdByLaunch
}
$ok = ($pkgJson.buildChannel -eq 'release') -and $ran -and $userdataCreated -and ($createdByLaunch.Count -eq 0)
$result = [ordered]@{ ok = $ok; package = $Pkg; checks = $checks; generatedAt = (Get-Date).ToString('s') }
$result | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $Qa 'r75-release-gate.json') -Encoding utf8
Remove-Item -LiteralPath $gate -Recurse -Force -ErrorAction SilentlyContinue
$result | ConvertTo-Json -Depth 6
if (-not $ok) { exit 1 }
