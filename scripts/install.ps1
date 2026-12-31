# Idempotent Windows PowerShell installer for awesome-free-astra-6.3
$ErrorActionPreference = "Stop"

$RepoDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$CodexDir = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME ".codex" }
$SkillsDir = Join-Path $CodexDir "skills"
$AgentsFile = Join-Path $CodexDir "AGENTS.md"
$StartMarker = "<!-- awesome-free-astra-6.3:start -->"
$EndMarker = "<!-- awesome-free-astra-6.3:end -->"

New-Item -ItemType Directory -Force -Path $CodexDir, $SkillsDir | Out-Null

# 1. Profile
Copy-Item -Force (Join-Path $RepoDir "configs\astra.config.toml") (Join-Path $CodexDir "astra.config.toml")

# 2. Skills
$SkillDirs = Get-ChildItem -Directory (Join-Path $RepoDir "skills") -Filter "astra-*"
foreach ($d in $SkillDirs) {
    $Target = Join-Path $SkillsDir $d.Name
    if (Test-Path $Target) { Remove-Item -Recurse -Force $Target }
    Copy-Item -Recurse -Force $d.FullName $Target
}

# 3. Marked AGENTS.md block
$SrcText = Get-Content -Raw -Encoding UTF8 (Join-Path $RepoDir "AGENTS.md")
$sIdx = $SrcText.IndexOf($StartMarker)
$eIdx = $SrcText.IndexOf($EndMarker) + $EndMarker.Length
$Block = $SrcText.Substring($sIdx, $eIdx - $sIdx)

if (Test-Path $AgentsFile) {
    $Existing = Get-Content -Raw -Encoding UTF8 $AgentsFile
    if ($Existing.Contains($StartMarker) -and $Existing.Contains($EndMarker)) {
        $a = $Existing.IndexOf($StartMarker)
        $b = $Existing.IndexOf($EndMarker) + $EndMarker.Length
        $Updated = $Existing.Substring(0, $a) + $Block + $Existing.Substring($b)
    } else {
        $Prefix = $Existing.TrimEnd()
        $Updated = if ($Prefix) { "$Prefix`n`n$Block`n" } else { "$Block`n" }
    }
} else {
    $Updated = "$Block`n"
}
Set-Content -NoNewline -Encoding UTF8 -Path $AgentsFile -Value $Updated

Write-Host "Installed awesome-free-astra-6.3 into $CodexDir ($($SkillDirs.Count) skills). Run: codex -p astra"
