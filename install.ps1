# 影片製作技能安裝程式 v0.11.2（2026-12-20）
# 用法：雙擊 install.cmd。重複執行沒關係，舊版會先備份。
param(
    [string]$SkillsDir = "",  # 指定安裝位置；沒填就自動找 Claude Code、Codex、Antigravity
    [switch]$Yes,             # 缺軟體時不再詢問，直接安裝
    [switch]$WithFlow,        # 加裝 Google Flow 要用的 Node.js 和 Chrome
    [switch]$CheckOnly        # 只檢查，不安裝
)
$ErrorActionPreference = "Stop"
if ([Console]::IsOutputRedirected) { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false }  # 給 AI 讀的時候中文不會變亂碼
$missing = @()
$name = "vertical-shorts-maker"
$src = Join-Path $PSScriptRoot $name

function Show-Ok($t) { Write-Host "  [OK] $t" -ForegroundColor Green }
function Show-Bad($t) { Write-Host "  [X]  $t" -ForegroundColor Red }
function Stop-Install($t) { Show-Bad $t; exit 1 }
function Update-Path {
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") + ";" + $env:Path
}
function Invoke-Quiet([scriptblock]$cmd) {
    # PS 5.1 會把 exe 的錯誤輸出當成例外，這裡只看結束碼
    $ErrorActionPreference = "SilentlyContinue"
    $out = & $cmd 2>$null
    if ($LASTEXITCODE -eq 0) { return ($out -join "`n") }
    return $null
}
function Find-Python {
    foreach ($c in @(@("python"), @("py", "-3"))) {
        if (-not (Get-Command $c[0] -ErrorAction SilentlyContinue)) { continue }
        $pre = @($c | Select-Object -Skip 1)
        $exe = Invoke-Quiet { & $c[0] @pre -c "import sys; print(sys.executable if sys.version_info >= (3,10) else '')" }
        if ($exe) { return $exe.Trim() }
    }
    return $null
}
function Find-FFmpeg { return (Get-Command ffmpeg -ErrorAction SilentlyContinue) -and (Get-Command ffprobe -ErrorAction SilentlyContinue) }
function Find-Chrome {
    foreach ($d in $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) {
        if ($d -and (Test-Path "$d\Google\Chrome\Application\chrome.exe")) { return $true }
    }
    return $false
}
function Show-Optional($found, $label, $use) {
    if ($found) { Show-Ok "$label（$use）" } else { Write-Host "  [--] 沒有 $label（$use）" -ForegroundColor Yellow }
}
function Install-App($label, $id) {
    if ($CheckOnly) { Show-Bad "沒有 $label"; return }
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Stop-Install "沒有 $label，這台電腦也沒有 winget，請先手動安裝 $label 再重跑。" }
    if (-not $Yes) {
        $a = Read-Host "  沒有 $label。要用 winget 安裝 $id 嗎？(Y/N)"
        if ($a -notmatch "^[Yy]") { Stop-Install "沒有安裝 $label，先停在這裡。" }
    }
    winget install --id $id -e --source winget --accept-package-agreements --accept-source-agreements
    Update-Path
}

if (-not (Test-Path (Join-Path $src "SKILL.md"))) { Stop-Install "找不到 $name 資料夾。請先把 ZIP 整個解壓縮，再執行安裝程式。" }

Write-Host "`n[1/5] Python 3.10 以上"
$py = Find-Python
if (-not $py) { Install-App "Python" "Python.Python.3.12"; $py = Find-Python }
if ($CheckOnly -and -not $py) { $missing += "Python" }
if ($py) { Show-Ok $py } elseif (-not $CheckOnly) { Stop-Install "裝好了但還找不到 Python。請關掉這個視窗，重新執行一次。" }

Write-Host "`n[2/5] FFmpeg"
if (-not (Find-FFmpeg)) { Install-App "FFmpeg" "Gyan.FFmpeg" }
if ($CheckOnly -and -not (Find-FFmpeg)) { $missing += "FFmpeg" }
if (Find-FFmpeg) { Show-Ok (Get-Command ffmpeg).Source } elseif (-not $CheckOnly) { Stop-Install "裝好了但還找不到 FFmpeg。請關掉這個視窗，重新執行一次。" }

Write-Host "`n[3/5] Python 套件 pillow、edge-tts"
if ($py) {
    $test = { & $py -c "import PIL, edge_tts; print('ok')" }
    if (-not (Invoke-Quiet $test) -and -not $CheckOnly) {
        & $py -m pip install --disable-pip-version-check pillow edge-tts
        if ($LASTEXITCODE -ne 0) { Stop-Install "套件安裝失敗，請確認網路後重跑。" }
    }
    if (Invoke-Quiet $test) { Show-Ok "套件可以使用" } else { Show-Bad "套件還沒裝好"; $missing += "Python 套件 pillow、edge-tts" }
} else { Show-Bad "要先有 Python"; $missing += "Python 套件 pillow、edge-tts" }

Write-Host "`n[4/5] 把技能放進 AI 工具"
if ($SkillsDir) { $targets = @($SkillsDir) }
else {
    $targets = @()
    if (Test-Path "$HOME\.claude") { $targets += "$HOME\.claude\skills" }
    if (Test-Path "$HOME\.codex") { $targets += "$HOME\.codex\skills" }
    if (Test-Path "$HOME\.gemini") { $targets += "$HOME\.gemini\config\skills" }
}
if (-not $targets) { $missing += "AI 工具（Claude Code、Codex 或 Antigravity）"; Show-Bad "找不到 Claude Code、Codex 或 Antigravity。請先安裝並開啟過其中一個，再重跑。" }
foreach ($t in $targets) {
    $dst = Join-Path $t $name
    if ($CheckOnly) { if (Test-Path $dst) { Show-Ok "已安裝：$dst" } else { Show-Bad "還沒安裝：$dst"; $missing += "技能（$t）" }; continue }
    if (Test-Path $dst) {
        # 備份不放在 skills 裡，否則 AI 會同時讀到新舊兩份
        $tag = ($t -replace "[:\\/]+", "_").Trim("_")
        $bak = Join-Path "$HOME\video-skill-backup" ("{0}_{1}" -f (Get-Date -Format "yyyyMMdd-HHmmss"), $tag)
        New-Item -ItemType Directory -Force (Split-Path $bak) | Out-Null
        Move-Item -LiteralPath $dst -Destination $bak
        Write-Host "  舊版已備份到 $bak"
    }
    New-Item -ItemType Directory -Force $t | Out-Null
    Copy-Item -LiteralPath $src -Destination $dst -Recurse
    Show-Ok $dst
}

if ($WithFlow -and -not $CheckOnly) {
    Write-Host "`n[加裝] Google Flow 要用的軟體"
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Install-App "Node.js" "OpenJS.NodeJS.LTS" }
    if (-not (Find-Chrome)) { Install-App "Google Chrome" "Google.Chrome" }
}
Write-Host "`n[選用] 用到才裝，沒有也能做影片"
Show-Optional (Get-Command node -ErrorAction SilentlyContinue) "Node.js" "Google Flow 動態影片"
Show-Optional (Find-Chrome) "Google Chrome" "Google Flow 動態影片"
Show-Optional (Get-Command codex -ErrorAction SilentlyContinue) "Codex 指令" "叫 ChatGPT Images 生圖、審腳本"
Show-Optional (Get-Command claude -ErrorAction SilentlyContinue) "Claude 指令" "請 Claude Code 審腳本"
Show-Optional (Get-Command agy -ErrorAction SilentlyContinue) "Antigravity 指令（agy）" "請 Antigravity 審腳本"
Show-Optional ([Environment]::GetEnvironmentVariable("GEMINI_API_KEY", "User")) "Gemini 金鑰" "Gemini TTS 旁白，只檢查有沒有，不會顯示內容"
Show-Optional (Get-Command git -ErrorAction SilentlyContinue) "Git" "安裝 BreezyVoice"
Show-Optional (Get-Command uv -ErrorAction SilentlyContinue) "uv" "安裝 BreezyVoice"
Show-Optional (Get-Command nvidia-smi -ErrorAction SilentlyContinue) "NVIDIA 顯示卡" "在自己的電腦跑 BreezyVoice"

if ($CheckOnly) {
    if ($missing) { Write-Host "`n還缺：$($missing -join '、')" -ForegroundColor Yellow } else { Write-Host "`n必裝的都有了。" -ForegroundColor Green }
    Write-Host "檢查完成，沒有安裝任何東西。"
    exit 0
}
if (-not $targets) { exit 1 }

Write-Host "`n[5/5] 試做兩支短片（長片、Shorts 各一支，約 1 到 2 分鐘，要連網路）"
$out = Join-Path ([Environment]::GetFolderPath("MyDocuments")) ("影片技能測試_" + (Get-Date -Format "yyyyMMdd-HHmmss"))
Copy-Item -LiteralPath (Join-Path $src "examples") -Destination $out -Recurse
foreach ($k in "short", "long") {
    & $py -X utf8 (Join-Path $src "scripts\make_video.py") --config (Join-Path $out "$k\project.json") --stills
    if ($LASTEXITCODE -ne 0) { Stop-Install "$k 測試失敗。把上面的錯誤訊息貼給 AI，請它幫你處理。" }
    Show-Ok "$k 測試影片完成"
}
Write-Host "`n全部完成。測試影片在：$out" -ForegroundColor Green
Write-Host "請打開影片，確認有畫面、有聲音。接著重開 AI 工具，說：用影片技能，幫我做一支 Shorts。"
