@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
if not defined STRUCTURE_VIEWER_PORT set "STRUCTURE_VIEWER_PORT=4173"
node "%~dp0tools\sv.mjs" start
if errorlevel 1 (
  echo 请先确认已安装 Node.js 22 或更高版本，再检查上方错误提示。
  pause
  exit /b 1
)
setlocal EnableDelayedExpansion
start "" "http://127.0.0.1:!STRUCTURE_VIEWER_PORT!/?demo=quick-linkage"
