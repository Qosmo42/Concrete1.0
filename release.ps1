# TomaPlan 发版脚本：打包 → 打标签 → 推送 → 建 GitHub Release → 上传 zip
#
# 用法：
#   .\release.ps1                                  # 用当前时间戳完整发一版
#   .\release.ps1 -Stamp 20261221-162 -SkipBuild    # 复用已打好的包，只发 Release
#   .\release.ps1 -NoUpload                         # 只打包 + 打标签 + 推送，不上传
#
# 前置：git 已配置 origin，仓库内有可用的 GitHub 凭据（git push 能直接过）。
# 说明：zip 200 MB 左右，超过 git 单文件 100 MB 上限，只能走 Releases，绝不进提交。

param(
  [string]$Stamp = (Get-Date -Format 'yyyyMMdd-HHmm'),
  [switch]$SkipBuild,
  [switch]$NoUpload,
  [string]$Proxy = ''
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$pkg = Get-Content -LiteralPath 'package.json' -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$pkg.version
$build = ($Stamp -split '-')[-1]          # 标签沿用 v2.5.53-162 这种短号，跟历史标签一致
$tag = "v$version-$build"
$zipName = "TomaPlan-$version-win32-x64-$Stamp.zip"
$zipPath = Join-Path 'dist' $zipName

function Step([string]$m) { Write-Host "== $m" }

# 0. 工作区必须干净，否则打出来的包和标签对不上
$dirty = git status --porcelain
if ($dirty -and -not $SkipBuild) { throw "工作区有未提交改动，先提交再发版（或用 -SkipBuild 只发包）" }

# 1. 打包
if (-not $SkipBuild) {
  Step "打包 $version（$Stamp）"
  & (Join-Path $PSScriptRoot 'build-app.ps1') -OutDir (Join-Path 'dist' "TomaPlan-win32-x64-$Stamp") -Stamp $Stamp -Shortcut -Zip | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "打包失败" }
}
if (-not (Test-Path -LiteralPath $zipPath)) { throw "找不到 $zipPath" }

# 2. 打标签（注解标签带 noreply 身份，两台机器上打出来的人一致）
if (-not (git tag --list $tag)) {
  Step "打标签 $tag"
  git tag -a $tag -m "TomaPlan $version ($Stamp)" | Out-Host
}

# 3. 推送提交与标签
Step "推送 main 与标签"
$proxyArgs = @()
if ($Proxy) { $proxyArgs = @('-c', "http.proxy=$Proxy", '-c', "https.proxy=$Proxy") }
git @proxyArgs push origin main | Out-Host
git @proxyArgs push origin "refs/tags/$tag" | Out-Host

if ($NoUpload) { Step "跳过上传（-NoUpload）"; return }

# 4. 建 Release 并上传 zip
$inp = "protocol=https`nhost=github.com`n`n"
$tok = (($inp | git credential fill 2>$null) | Where-Object { $_ -like 'password=*' }) -replace '^password=', ''
if (-not $tok) { throw "取不到 GitHub 凭据，先在终端里 git push 一次完成授权" }

$repo = 'divingmiao/TomaPlan'
$hdr = @{ Authorization = "token $tok"; 'User-Agent' = 'TomaPlan-release'; Accept = 'application/vnd.github+json' }
$req = @{ Headers = $hdr; TimeoutSec = 60 }
if ($Proxy) { $req.Proxy = $Proxy }

# Release 正文：从 CHANGELOG.md 里切出这个版本的小节
$raw = Get-Content -LiteralPath 'CHANGELOG.md' -Raw -Encoding UTF8
$parts = [regex]::Split($raw, '(?m)^## ')
$sec = $parts | Where-Object { ($_ -split "`r?`n")[0] -match [regex]::Escape($version) } | Select-Object -First 1
$body = if ($sec) {
  $head = ($sec -split "`r?`n")[0]
  $text = (($sec -split "`r?`n", 2)[1]).Trim()
  if ($text.Length -gt 12000) { $text = $text.Substring(0, 12000) + "`n`n（后略，完整内容见仓库 CHANGELOG.md）" }
  "**$head**`n`n$text`n`n---`n完整版本历史见 [CHANGELOG.md](https://github.com/divingmiao/TomaPlan/blob/main/CHANGELOG.md)。"
} else { "TomaPlan $version。完整更新记录见 CHANGELOG.md。" }

Step "建 Release $tag"
$rel = $null
try {
  $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/tags/$tag" @req
} catch {
  $payload = @{ tag_name = $tag; name = "TomaPlan $version"; body = $body; draft = $false; prerelease = $false } | ConvertTo-Json -Depth 4
  $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases" -Method Post -Headers $hdr `
    -Body ([Text.Encoding]::UTF8.GetBytes($payload)) -ContentType 'application/json; charset=utf-8' `
    -TimeoutSec 90 -Proxy $(if ($Proxy) { $Proxy } else { $null })
}

$assets = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/$($rel.id)/assets" @req
if ($assets | Where-Object { $_.name -eq $zipName }) {
  Step "资产已存在，跳过上传"
} else {
  Step "上传 $zipName"
  $curlArgs = @('--silent', '--show-error', '--progress-bar', '--max-time', '3600', '-X', 'POST',
    '-H', "Authorization: token $tok", '-H', 'User-Agent: TomaPlan-release', '-H', 'Content-Type: application/zip',
    '--data-binary', "@$zipPath")
  if ($Proxy) { $curlArgs = @('--proxy', $Proxy) + $curlArgs }
  & curl.exe @curlArgs "https://uploads.github.com/repos/$repo/releases/$($rel.id)/assets?name=$zipName"
  if ($LASTEXITCODE -ne 0) { throw "上传失败（exit=$LASTEXITCODE）" }
}

Step "完成：https://github.com/$repo/releases/tag/$tag"
