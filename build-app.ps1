# TomaPlan · 打包成桌面版（无需 electron-builder）
# 做法：把 node_modules\electron\dist 的运行时整体复制一份，再把 app 代码放进 resources\app。
# 优点：不依赖网络、不动 npm 依赖、随时可以重跑；产物双击 exe 就能用。
#
# 用法（在工程根目录）：
#   powershell -ExecutionPolicy Bypass -File .\build-app.ps1
#   powershell -ExecutionPolicy Bypass -File .\build-app.ps1 -Shortcut     # 顺便在桌面放一个快捷方式
#   powershell -ExecutionPolicy Bypass -File .\build-app.ps1 -Qa           # 仅测试用：构建包内开放 FF_* QA 通道
#   powershell -ExecutionPolicy Bypass -File .\build-app.ps1 -Zip          # 构建后同时生成版本化 zip
#
# 版本唯一来源：根目录 package.json 的 version。
# 成品内 package.json、exe 文件版本、默认输出目录、zip 文件名都从它生成。

param(
  [switch]$Shortcut,
  [switch]$Qa,
  [switch]$Zip,
  [string]$OutDir = '',
  [string]$Stamp = (Get-Date -Format 'yyyyMMdd-HHmm')
)

$ErrorActionPreference = 'Stop'

$Root = $PSScriptRoot
$AppName = 'TomaPlan'

# 读取并校验版本：package.json 是唯一来源，changelog 顶部必须与它一致。
$SourcePkgPath = Join-Path $Root 'package.json'
if (-not (Test-Path -LiteralPath $SourcePkgPath)) { throw "找不到 package.json：$SourcePkgPath" }
$SourcePkg = Get-Content -LiteralPath $SourcePkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
$AppVersion = [string]$SourcePkg.version
if ($AppVersion -notmatch '^\d+\.\d+\.\d+$') {
  throw "package.json 的 version 必须是 x.y.z：$AppVersion"
}
$versionParts = @($AppVersion.Split('.')) + @('0', '0', '0', '0')
$FileVersion = ($versionParts[0..3] -join '.')

$ChangelogPath = Join-Path $Root 'app\data\changelog.js'
if (Test-Path -LiteralPath $ChangelogPath) {
  $match = Select-String -LiteralPath $ChangelogPath -Pattern "version:\s*'([0-9]+\.[0-9]+\.[0-9]+)'" | Select-Object -First 1
  if (-not $match) { throw "无法从 changelog.js 读取版本号" }
  $changelogVersion = $match.Matches[0].Groups[1].Value
  if ($changelogVersion -ne $AppVersion) {
    throw "版本不一致：package.json=$AppVersion，changelog=$changelogVersion"
  }
}

if (-not $OutDir) { $OutDir = Join-Path (Join-Path $Root 'dist') "$AppName-$AppVersion-win32-x64" }
$OutDir = [IO.Path]::GetFullPath($OutDir)
$ElectronDist = Join-Path $Root 'node_modules\electron\dist'
$ExeOut = Join-Path $OutDir "$AppName.exe"
Write-Host "版本：$AppVersion（exe 文件版本 $FileVersion）"

if (-not (Test-Path -LiteralPath (Join-Path $ElectronDist 'electron.exe'))) {
  throw "找不到 Electron 运行时：$ElectronDist（先 npm install）"
}

Write-Host "1/4 清理旧的产物目录"
if (Test-Path -LiteralPath $OutDir) { Remove-Item -LiteralPath $OutDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "2/4 复制 Electron 运行时（约 300MB，慢一点）"
Copy-Item -Path (Join-Path $ElectronDist '*') -Destination $OutDir -Recurse -Force
Rename-Item -LiteralPath (Join-Path $OutDir 'electron.exe') -NewName "$AppName.exe"
$defaultAsar = Join-Path $OutDir 'resources\default_app.asar'
if (Test-Path -LiteralPath $defaultAsar) { Remove-Item -LiteralPath $defaultAsar -Force }

Write-Host "3/4 放入应用代码 resources\app"
$AppOut = Join-Path $OutDir 'resources\app'
New-Item -ItemType Directory -Force -Path $AppOut | Out-Null
Copy-Item -LiteralPath (Join-Path $Root 'main.js') -Destination $AppOut -Force
Copy-Item -LiteralPath (Join-Path $Root 'weather-service.js') -Destination $AppOut -Force
Copy-Item -LiteralPath (Join-Path $Root 'preload.js') -Destination $AppOut -Force
Copy-Item -LiteralPath (Join-Path $Root 'app') -Destination $AppOut -Recurse -Force
Copy-Item -LiteralPath (Join-Path $Root 'assets') -Destination $AppOut -Recurse -Force

# 发布包不带 QA 沙箱和测试数据
$qaOut = Join-Path $AppOut 'qa'
if (Test-Path -LiteralPath $qaOut) { Remove-Item -LiteralPath $qaOut -Recurse -Force }
$debugOut = Join-Path $OutDir 'debug.log'
if (Test-Path -LiteralPath $debugOut) { Remove-Item -LiteralPath $debugOut -Force }

# 死重剔除：源码里的历史备份图、只在打包时用的 rcedit，都不进成品
# 历史图命名约定（都带日期或版本尾标，且代码零引用）：
#   *.bak*  *-garden.backup-20261205.png  scene_pond.pre-land-20261205.webp
#   scene_pond.fakecircle-20261205.webp   scene_pond.v108-20261205.webp
# 只认这些尾标 + 日期/版本号，避免误删正常素材。
$historyPattern = '(?i)(\.bak|\.backup-|\.pre-land-|\.fakecircle-|\.v\d+[a-z]?-)'
$historyFiles = Get-ChildItem -LiteralPath (Join-Path $AppOut 'app') -Recurse -File |
  Where-Object { $_.Name -match $historyPattern }
if ($historyFiles) {
  $histKB = [int](((($historyFiles | Measure-Object Length -Sum).Sum) / 1KB))
  $historyFiles | Remove-Item -Force
  Write-Host "   已剔除 app 内历史备份 $($historyFiles.Count) 个（约 $histKB KB）"
  $historyFiles | ForEach-Object { Write-Host "     - $($_.FullName.Substring($AppOut.Length + 1))" }
}
$rceditInPkg = Join-Path $AppOut 'assets\rcedit-x64.exe'
if (Test-Path -LiteralPath $rceditInPkg) { Remove-Item -LiteralPath $rceditInPkg -Force; Write-Host "   已剔除成品内的 rcedit-x64.exe（仅打包时需要）" }

$pkg = [ordered]@{
  name = 'tomaplan'
  productName = $AppName
  version = $AppVersion
  description = 'TomaPlan —— 面向日常专注与学习工作的模块化计时软件'
  main = 'main.js'
  author = 'TomaPlan'
  license = 'MIT'
  buildChannel = $(if ($Qa) { 'qa' } else { 'release' })
}
$pkgJson = $pkg | ConvertTo-Json -Depth 4
$pkgPath = Join-Path $AppOut 'package.json'
[IO.File]::WriteAllText($pkgPath, $pkgJson, (New-Object Text.UTF8Encoding $false))

# 有 rcedit 就把 exe 的图标/产品名/版本换成本软件的；没有就保持 Electron 默认图标
$RcEdit = Join-Path $Root 'assets\rcedit-x64.exe'
if (Test-Path -LiteralPath $RcEdit) {
  Write-Host "   用 rcedit 写入 exe 图标与版本信息"
  $rceditOk = $false
  for ($attempt = 0; $attempt -lt 3; $attempt++) {
    & $RcEdit $ExeOut --set-icon (Join-Path $Root 'assets\icon.ico') `
      --set-file-version $FileVersion --set-product-version $FileVersion `
      --set-version-string 'ProductName' $AppName `
      --set-version-string 'FileDescription' "$AppName · 专注计时" `
      --set-version-string 'CompanyName' 'TomaPlan' 2>$null
    if ($LASTEXITCODE -eq 0) { $rceditOk = $true; break }
    Start-Sleep -Milliseconds 800
  }
  if (-not $rceditOk) { Write-Host "   rcedit 连续 3 次失败（exit $LASTEXITCODE），exe 图标保持默认" }
} else {
  Write-Host "   未找到 assets\rcedit-x64.exe：exe 图标仍是 Electron 默认（窗口与托盘图标已是本软件的）"
}

$readme = @"
$AppName 桌面版（免安装）
====================

版本：$AppVersion

双击「$AppName.exe」即可启动，不用 npm start，也不用装 Node。

- 数据位置：%APPDATA%\YanTuTomato\data\store.json（产品名改为 TomaPlan 后仍沿用旧目录，旧存档直接可用）
- 备份位置：%APPDATA%\YanTuTomato\data\backup\
- 周报分享图默认目录：%APPDATA%\YanTuTomato\data\reports\
- 关窗口默认收进托盘；想开机自动启动：设置 → 提醒与窗口 → 打开「开机自动启动」
- 想放到桌面/开始菜单：右键这个 exe → 发送到 → 桌面快捷方式

整个文件夹可以一起挪到别处或拷到另一台 Windows（x64）机器，保持文件夹完整即可。
"@
$readmePath = Join-Path $OutDir '使用说明.txt'
[IO.File]::WriteAllText($readmePath, $readme, (New-Object Text.UTF8Encoding $true))

Write-Host "4/4 完成：$OutDir"

if ($Shortcut) {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $lnk = Join-Path $desktop "$AppName.lnk"
  $ws = New-Object -ComObject WScript.Shell
  $s = $ws.CreateShortcut($lnk)
  $s.TargetPath = $ExeOut
  $s.WorkingDirectory = $OutDir
  $s.IconLocation = $ExeOut
  $s.Description = "$AppName · 专注 · 记录 · 生长"
  $s.Save()
  Write-Host "   已创建桌面快捷方式：$lnk"
  $oldLnk = Join-Path $desktop '研途番茄.lnk'
  if (Test-Path -LiteralPath $oldLnk) {
    try {
      $old = $ws.CreateShortcut($oldLnk)
      if ($old.TargetPath -like '*研途番茄*') { Remove-Item -LiteralPath $oldLnk -Force }
    } catch { /* 旧快捷方式读取失败就保留 */ }
  }
}

if ($Zip) {
  $distDir = Join-Path $Root 'dist'
  New-Item -ItemType Directory -Force -Path $distDir | Out-Null
  $zipName = if ($Qa) {
    "$AppName-$AppVersion-qa-win32-x64-$Stamp.zip"
  } else {
    "$AppName-$AppVersion-win32-x64-$Stamp.zip"
  }
  $zipPath = Join-Path $distDir $zipName
  if ([IO.Path]::GetFullPath($zipPath).StartsWith($OutDir + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw "压缩包不能放进成品目录：$zipPath"
  }
  if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::CreateFromDirectory(
    $OutDir,
    $zipPath,
    [IO.Compression.CompressionLevel]::Optimal,
    $true
  )
  $zipSize = [math]::Round(((Get-Item -LiteralPath $zipPath).Length / 1MB), 1)
  Write-Host "   压缩包：$zipPath（$zipSize MB）"
}

$size = [math]::Round(((Get-ChildItem -LiteralPath $OutDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 1)
Write-Host "   体积：$size MB"

# 打完就清 dist：只留最近 2 个安装目录与 4 个 zip（规则见 qa/clean-dist.ps1）
$cleaner = Join-Path $PSScriptRoot 'qa\clean-dist.ps1'
if ((Test-Path -LiteralPath $cleaner) -and -not $Qa) {
  Write-Host ''
  Write-Host '== 清理 dist =='
  try { & $cleaner -KeepDirs 2 -KeepZips 4 | ForEach-Object { Write-Host "   $_" } }
  catch { Write-Host "   清理失败（不影响本次打包）：$($_.Exception.Message)" }
}
