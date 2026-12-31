# Clean Windows PowerShell uninstaller for awesome-free-astra-6.3
$ErrorActionPreference = "Stop"

$RepoDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$CodexDir = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME ".codex" }
$SkillsDir = Join-Path $CodexDir "skills"
$AgentsFile = Join-Path $CodexDir "AGENTS.md"
$StartMarker = "<!-- awesome-free-astra-6.3:start -->"
$EndMarker = "<!-- awesome-free-astra-6.3:end -->"

$ProfilePath = Join-Path $CodexDir "astra.config.toml"
if (Test-Path $ProfilePath) { Remove-Item -Force $ProfilePath }

$SkillDirs = Get-ChildItem -Directory (Join-Path $RepoDir "skills") -Filter "astra-*"
foreach ($d in $SkillDirs) {
    $Target = Join-Path $SkillsDir $d.Name
    if (Test-Path $Target) { Remove-Item -Recurse -Force $Target }
}

if (Test-Path $AgentsFile) {
    $Text = Get-Content -Raw -Encoding UTF8 $AgentsFile
    if ($Text.Contains($StartMarker) -and $Text.Contains($EndMarker)) {
        $a = $Text.IndexOf($StartMarker)
        $b = $Text.IndexOf($EndMarker) + $EndMarker.Length
        $Cleaned = ($Text.Substring(0, $a).TrimEnd() + "`n`n" + $Text.Substring($b).TrimStart()).Trim()
        if ($Cleaned) {
            Set-Content -NoNewline -Encoding UTF8 -Path $AgentsFile -Value "$Cleaned`n"
        } else {
            Remove-Item -Force $AgentsFile
        }
    }
}

Write-Host "Uninstalled awesome-free-astra-6.3 from $CodexDir."
