<#
.SYNOPSIS
  Publish this repository to GitHub and attach the ISO as a release (Windows PowerShell / PowerShell 7).

.PREREQUISITES
  - Git for Windows and the GitHub CLI (https://cli.github.com), logged in once with:  gh auth login
  - scrub.iso and scrub.iso.sha256 placed in this folder.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\publish.ps1
  powershell -ExecutionPolicy Bypass -File .\publish.ps1 -Name my-repo -Private
#>
param(
    [string]$Name = 'scrub-secure-erase',
    [switch]$Private,
    [string]$Tag = 'v1.0.0'
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Invoke-Native {
    param([Parameter(Mandatory)][string]$Exe, [string[]]$Arguments)
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "'$Exe $($Arguments -join ' ')' failed with exit code $LASTEXITCODE" }
}

foreach ($tool in 'git', 'gh') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "'$tool' was not found. Install Git for Windows (https://git-scm.com) and the GitHub CLI (https://cli.github.com)."
    }
}
& gh auth status *> $null
if ($LASTEXITCODE -ne 0) { throw "Not logged in to GitHub. Run:  gh auth login" }

foreach ($f in 'scrub.iso', 'scrub.iso.sha256') {
    if (-not (Test-Path -LiteralPath $f)) { throw "Missing $f - copy it into $PSScriptRoot first." }
}

# Verify the ISO against its checksum file ("<hash>  scrub.iso")
$expected = ((Get-Content -LiteralPath 'scrub.iso.sha256' -Raw).Trim() -split '\s+')[0].ToLowerInvariant()
$actual = (Get-FileHash -LiteralPath 'scrub.iso' -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actual -ne $expected) { throw "Checksum mismatch for scrub.iso (expected $expected, got $actual)." }
Write-Host "scrub.iso checksum OK ($actual)"

if (-not (Test-Path -LiteralPath '.git')) { Invoke-Native git @('init', '-q', '-b', 'main') }
Invoke-Native git @('add', '-A')
if (git status --porcelain) { Invoke-Native git @('commit', '-q', '-m', "Scrub: Secure Erase Platform $Tag") }

$visibility = if ($Private) { '--private' } else { '--public' }
Invoke-Native gh @('repo', 'create', $Name, $visibility, '--source=.', '--remote=origin', '--push',
    '--description', 'Scrub: Secure Erase Platform - bootable USB tool to securely erase SSD/NVMe drives (NIST 800-88, PCI DSS, IEEE 2883) with PDF sanitization reports')

Invoke-Native gh @('release', 'create', $Tag, 'scrub.iso', 'scrub.iso.sha256',
    '--title', "Scrub: Secure Erase Platform $Tag", '--notes-file', 'RELEASE_NOTES.md')

$url = (& gh repo view --json url -q .url)
Write-Host "Published: $url/releases/tag/$Tag"
