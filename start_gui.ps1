$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = if ($env:WECHAT_ONEBOT_WEB_PORT) { [int]$env:WECHAT_ONEBOT_WEB_PORT } else { 6188 }
$url = "http://127.0.0.1:$port"
$forceRestart = $args -contains "--restart"
$passArgs = @($args | Where-Object { $_ -ne "--restart" })

$listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($listening) {
    $isUpToDate = $false
    if (-not $forceRestart) {
        try {
            $cssResp = Invoke-WebRequest -Uri "$url/static/app.css" -UseBasicParsing -TimeoutSec 2
            $jsResp = Invoke-WebRequest -Uri "$url/static/app.js" -UseBasicParsing -TimeoutSec 2
            if ($cssResp.StatusCode -eq 200 -and $jsResp.StatusCode -eq 200) {
                $isUpToDate = $true
            }
        } catch {
            $isUpToDate = $false
        }
    }

    if ($isUpToDate) {
        Write-Host "WeChat-OneBot 管理控制台已在运行中，正在打开浏览器：$url" -ForegroundColor Green
        Start-Process $url
        exit 0
    }

    $stoppedOld = $false
    foreach ($conn in $listening) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
        if ($proc -and $proc.CommandLine -like "*run_gui.py*") {
            Write-Host "检测到旧版 Web GUI 进程 (PID=$($conn.OwningProcess))，正在自动重启为最新版..." -ForegroundColor Yellow
            Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
            $stoppedOld = $true
        }
    }
    if ($stoppedOld) {
        Start-Sleep -Milliseconds 600
    } else {
        Write-Host "端口 $port 已被其他程序占用，请更换 WECHAT_ONEBOT_WEB_PORT 后重试。" -ForegroundColor Red
        exit 1
    }
}

Write-Host "正在启动 WeChat-OneBot 管理控制台：$url" -ForegroundColor Cyan
if ($passArgs -contains "--open-browser") {
    python (Join-Path $root "run_gui.py") @passArgs
} else {
    python (Join-Path $root "run_gui.py") --open-browser @passArgs
}
