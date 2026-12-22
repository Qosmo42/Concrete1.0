$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$tokPath = Join-Path $root "data\agent_wechat_token.txt"
if (-not (Test-Path $tokPath)) {
    throw "Token file not found: $tokPath (please place your agent-wechat scoped token there)"
}
$env:WECHAT_ONEBOT_TOKEN = (Get-Content $tokPath -Raw).Trim()
# Leave WECHAT_ONEBOT_ACCOUNT_ID unset to auto-select the first available account,
# or pass it via environment variable before running this script.
$env:WECHAT_ONEBOT_ALLOWED_THREADS = "filehelper"
$env:WECHAT_ONEBOT_ALLOW_FILEHELPER_SELF = "true"
$env:WECHAT_ONEBOT_DB_PATH = Join-Path $root "data\bridge_live.db"
$env:WECHAT_ONEBOT_MEDIA_CACHE_DIR = Join-Path $root "data\media_live"

Write-Host "Starting wechat_onebot bridge (LOCKED to filehelper only)..."
python (Join-Path $root "run_bridge.py") @args
