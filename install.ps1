$ErrorActionPreference = "Stop"
$SkillName = "launch-shield-pro"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Installing $SkillName (Starlake)..." -ForegroundColor Green

$Targets = @(
    "$HOME\.claude\skills\$SkillName",
    "$HOME\.gemini\skills\$SkillName",
    "$HOME\.codex\skills\$SkillName"
)

foreach ($Target in $Targets) {
    $Parent = Split-Path -Parent $Target
    New-Item -ItemType Directory -Force -Path $Parent | Out-Null
    if (Test-Path $Target) { Remove-Item -Recurse -Force $Target }
    Copy-Item -Recurse -Force -Path $ScriptDir -Destination $Target
    if (Test-Path "$Target\.git") { Remove-Item -Recurse -Force "$Target\.git" }
    Write-Host "  -> Installed to $Target" -ForegroundColor Green
}

Write-Host ""
Write-Host "Done! Run: python `"$HOME\.claude\skills\$SkillName\scripts\shield_audit.py`" checklist"
