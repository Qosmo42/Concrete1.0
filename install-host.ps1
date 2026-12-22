[CmdletBinding()]
param(
    [Parameter(Position = 0, ValueFromRemainingArguments = $true)]
    [string[]]$ExtensionIds
)

$ErrorActionPreference = 'Stop'

$HostName = 'com.enhanced.chromeapps'
$RepoDir = (Resolve-Path $PSScriptRoot).Path
$NativeDir = Join-Path $RepoDir 'native-host'
$HostScript = Join-Path $NativeDir 'host.py'
$HostBat = Join-Path $NativeDir 'host.bat'
$ManifestPath = Join-Path $NativeDir "$HostName.json"
$RegPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"

if (-not (Test-Path $HostScript)) {
    throw "Missing native host script: $HostScript"
}

function Get-DeterministicChromeExtensionId {
    param([string]$DirectoryPath)

    $fullPath = [System.IO.Path]::GetFullPath($DirectoryPath).TrimEnd('\', '/')
    if ($fullPath.Length -ge 2 -and $fullPath[1] -eq ':') {
        $fullPath = $fullPath.Substring(0, 1).ToUpperInvariant() + $fullPath.Substring(1)
    }

    $bytes = [System.Text.Encoding]::Unicode.GetBytes($fullPath)
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    try {
        $hash = $sha256.ComputeHash($bytes)
    } finally {
        $sha256.Dispose()
    }

    $sb = New-Object System.Text.StringBuilder 32
    for ($i = 0; $i -lt 16; $i++) {
        $b = $hash[$i]
        [void]$sb.Append([char]([int][char]'a' + (($b -shr 4) -band 0x0F)))
        [void]$sb.Append([char]([int][char]'a' + ($b -band 0x0F)))
    }
    return $sb.ToString()
}

function Find-LoadedExtensionIds {
    param([string]$TargetRepoDir)

    $found = New-Object System.Collections.Generic.List[string]
    $userData = Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data'
    if (-not (Test-Path $userData)) {
        return $found
    }

    $normTarget = [System.IO.Path]::GetFullPath($TargetRepoDir).TrimEnd('\', '/').ToLowerInvariant()
    $profileDirs = Get-ChildItem -Path $userData -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -eq 'Default' -or $_.Name -like 'Profile *' }

    foreach ($prof in $profileDirs) {
        foreach ($prefName in @('Secure Preferences', 'Preferences')) {
            $prefPath = Join-Path $prof.FullName $prefName
            if (-not (Test-Path $prefPath)) { continue }
            try {
                $json = Get-Content -Path $prefPath -Raw -Encoding UTF8 | ConvertFrom-Json
                $settings = $json.extensions.settings
                if ($null -eq $settings) { continue }
                foreach ($prop in $settings.PSObject.Properties) {
                    $extId = $prop.Name
                    $info = $prop.Value
                    $extPath = [string]$info.path
                    if (-not $extPath) { continue }
                    try {
                        $normExt = [System.IO.Path]::GetFullPath($extPath).TrimEnd('\', '/').ToLowerInvariant()
                    } catch {
                        $normExt = $extPath.TrimEnd('\', '/').ToLowerInvariant()
                    }
                    if ($normExt -eq $normTarget -and -not $found.Contains($extId)) {
                        $found.Add($extId)
                    }
                }
            } catch {
                # Ignore unreadable preference files
            }
        }
    }
    return $found
}

function Find-Python3Executable {
    $candidates = @()

    $cmdPython = Get-Command python -ErrorAction SilentlyContinue
    if ($cmdPython) { $candidates += ,@($cmdPython.Source, @()) }

    $cmdPy = Get-Command py -ErrorAction SilentlyContinue
    if ($cmdPy) { $candidates += ,@($cmdPy.Source, @('-3')) }

    $cmdPython3 = Get-Command python3 -ErrorAction SilentlyContinue
    if ($cmdPython3) { $candidates += ,@($cmdPython3.Source, @()) }

    foreach ($cand in $candidates) {
        $exe = $cand[0]
        $prefixArgs = $cand[1]
        try {
            $probeArgs = $prefixArgs + @('-c', 'import sys; assert sys.version_info >= (3, 8); print(sys.executable)')
            $out = & $exe @probeArgs 2>$null
            if ($LASTEXITCODE -eq 0 -and $out) {
                $resolved = ($out | Select-Object -Last 1).Trim()
                if ($resolved -and (Test-Path $resolved)) {
                    return $resolved
                }
            }
        } catch {
            continue
        }
    }

    throw 'Python 3.8+ was not found in PATH. Please install Python 3 and retry.'
}

$pythonExe = Find-Python3Executable

# Collect allowed extension IDs
$idSet = New-Object System.Collections.Generic.List[string]
if ($ExtensionIds) {
    foreach ($rawId in $ExtensionIds) {
        $trimmed = $rawId.Trim().ToLowerInvariant()
        if ($trimmed -match '^[a-p]{32}$' -and -not $idSet.Contains($trimmed)) {
            $idSet.Add($trimmed)
        } elseif ($trimmed) {
            throw "Invalid Chrome Extension ID: $rawId (expected 32 lowercase letters a-p)"
        }
    }
}

if ($idSet.Count -eq 0) {
    foreach ($loadedId in (Find-LoadedExtensionIds -TargetRepoDir $RepoDir)) {
        if (-not $idSet.Contains($loadedId)) {
            $idSet.Add($loadedId)
        }
    }
    $predictedId = Get-DeterministicChromeExtensionId -DirectoryPath $RepoDir
    if (-not $idSet.Contains($predictedId)) {
        $idSet.Add($predictedId)
    }
}

$allowedOrigins = @($idSet | ForEach-Object { "chrome-extension://$_/" })

# Write native-host\host.bat (UTF-8 without BOM, CRLF)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$batContent = "@echo off`r`n`"$pythonExe`" -u `"%~dp0host.py`" %*`r`n"
[System.IO.File]::WriteAllText($HostBat, $batContent, $utf8NoBom)

# Write native-host\com.enhanced.chromeapps.json (UTF-8 without BOM)
$manifestObj = [ordered]@{
    name            = $HostName
    description     = 'Enhanced Chrome Apps local PWA reader'
    path            = $HostBat
    type            = 'stdio'
    allowed_origins = $allowedOrigins
}
$manifestJson = ($manifestObj | ConvertTo-Json -Depth 4) + "`r`n"
[System.IO.File]::WriteAllText($ManifestPath, $manifestJson, $utf8NoBom)

# Register in HKCU (no Administrator privileges needed)
if (-not (Test-Path $RegPath)) {
    New-Item -Path $RegPath -Force | Out-Null
}
Set-ItemProperty -Path $RegPath -Name '(Default)' -Value $ManifestPath

Write-Host '[OK] Python 3:' $pythonExe
Write-Host '[OK] Native Host wrapper:' $HostBat
Write-Host '[OK] Native Messaging manifest:' $ManifestPath
Write-Host '[OK] Registry key:' $RegPath
Write-Host '[OK] Allowed extension origin(s):' ($allowedOrigins -join ', ')
Write-Host ''
Write-Host 'Next step in Chrome:'
Write-Host '  1. Open chrome://extensions/ and enable Developer mode.'
Write-Host "  2. Click 'Load unpacked' and select: $RepoDir"
Write-Host '  3. Open chrome://apps/ to use Enhanced Chrome Apps.'
