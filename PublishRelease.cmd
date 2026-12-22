@echo off
setlocal
cd /d "%~dp0"
if "%~1"=="" (
 echo Usage: PublishRelease.cmd v1.2.3
 exit /b 1
)
set "VODKA_RELEASE_TAG=%~1"
powershell -NoProfile -Command "if ($env:VODKA_RELEASE_TAG -notmatch '^v[0-9]+\.[0-9]+\.[0-9]+$' -or !(Get-Content Setup.cs -Raw).Contains('Version='+[char]34+$env:VODKA_RELEASE_TAG.Substring(1)+[char]34)) {throw 'Tag must match Setup.cs'}"
if errorlevel 1 exit /b 1
call build.cmd
if errorlevel 1 exit /b 1
powershell -NoProfile -File package.ps1
if errorlevel 1 exit /b 1
gh release create "%~1" release/VODKA-Mod-Updater-Setup.exe release/VODKA-Mod-Updater-portable-win-x64.zip --repo Kelltomal/VODKA-Mod-Updater --verify-tag --notes-file release/RELEASE.md --title "VODKA Mod Updater %~1 - Windows x64"
