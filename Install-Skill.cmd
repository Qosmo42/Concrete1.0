@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
node "%~dp0scripts\install-skill.mjs"
if errorlevel 1 (
  pause
  exit /b 1
)
pause
