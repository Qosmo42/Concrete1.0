<#
.SYNOPSIS
    Portable, idempotent, non-admin installer and desktop shortcut creator for AudioFlow.

.DESCRIPTION
    Creates or reuses a local Python virtual environment under the AudioFlow directory,
    installs locked runtime dependencies from requirements-lock.txt, ensures the custom
    application icon exists, and creates/updates an AudioFlow desktop shortcut that
    launches the GUI directly without a visible terminal window.
    No administrator privileges and no hardcoded user or machine paths are required.
#>
[CmdletBinding()]
param(
    [string]$InstallDir = "",
    [string]$ShortcutDir = "",
    [string]$ShortcutName = "AudioFlow",
    [switch]$SkipDependencies,
    [switch]$SkipShortcut,
    [switch]$VerifyLaunch
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Resolve-DesktopDirectory {
    $desktop = [Environment]::GetFolderPath('Desktop')
    if (-not [string]::IsNullOrWhiteSpace($desktop)) {
        return $desktop
    }
    $shell = New-Object -ComObject WScript.Shell
    $fallback = $shell.SpecialFolders('Desktop')
    if (-not [string]::IsNullOrWhiteSpace($fallback)) {
        return $fallback
    }
    throw "Could not resolve the current user's Desktop folder."
}

function Find-SystemPython {
    $candidates = @(
        @{ Exe = 'py'; Args = @('-3.12') },
        @{ Exe = 'py'; Args = @('-3') },
        @{ Exe = 'python'; Args = @() }
    )
    foreach ($cand in $candidates) {
        $cmd = Get-Command $cand.Exe -ErrorAction SilentlyContinue
        if ($null -eq $cmd) {
            continue
        }
        try {
            $checkArgs = @($cand.Args + @('-c', 'import sys; print(f"{sys.version_info[0]}.{sys.version_info[1]}")'))
            $ver = & $cmd.Source @checkArgs 2>$null
            if ($LASTEXITCODE -eq 0 -and $ver -match '^(\d+)\.(\d+)$') {
                $major = [int]$Matches[1]
                $minor = [int]$Matches[2]
                if ($major -gt 3 -or ($major -eq 3 -and $minor -ge 11)) {
                    return @{ Exe = $cmd.Source; Args = $cand.Args; Version = $ver.Trim() }
                }
            }
        } catch {
            continue
        }
    }
    return $null
}

if ([string]::IsNullOrWhiteSpace($InstallDir)) {
    $InstallDir = $PSScriptRoot
}
$InstallDir = (Resolve-Path -Path $InstallDir).Path

$lockFile = Join-Path $InstallDir 'requirements-lock.txt'
$launcherPath = Join-Path $InstallDir 'Launch-AudioFlow.pyw'
$iconScript = Join-Path $InstallDir 'scripts\generate_app_icon.py'
$iconPath = Join-Path $InstallDir 'assets\audioflow.ico'
$venvDir = Join-Path $InstallDir '.venv'
$venvScripts = Join-Path $venvDir 'Scripts'
$venvPython = Join-Path $venvScripts 'python.exe'
$venvPythonW = Join-Path $venvScripts 'pythonw.exe'

if (-not (Test-Path -LiteralPath $launcherPath)) {
    throw "Launcher not found: $launcherPath"
}

if (-not $SkipDependencies) {
    if (-not (Test-Path -LiteralPath $lockFile)) {
        throw "Lock file not found: $lockFile"
    }

    $uvCmd = Get-Command uv -ErrorAction SilentlyContinue
    if ($null -ne $uvCmd) {
        Write-Host "Using uv: $($uvCmd.Source)"
        if (-not (Test-Path -LiteralPath $venvPython)) {
            Write-Host "Creating virtual environment at $venvDir..."
            & $uvCmd.Source venv --python 3.12 $venvDir
            if ($LASTEXITCODE -ne 0) {
                & $uvCmd.Source venv $venvDir
                if ($LASTEXITCODE -ne 0) {
                    throw "Failed to create virtual environment with uv."
                }
            }
        } else {
            Write-Host "Reusing existing virtual environment at $venvDir"
        }

        Write-Host "Installing locked dependencies with uv (native OS TLS store)..."
        & $uvCmd.Source pip install --native-tls --python $venvPython -r $lockFile
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to install dependencies from $lockFile using uv."
        }
    } else {
        $sysPy = Find-SystemPython
        if ($null -eq $sysPy) {
            throw "Neither 'uv' nor Python 3.11+ was found on PATH. Install Python 3.12 or uv and re-run Install-AudioFlow.ps1."
        }
        Write-Host "Using Python $($sysPy.Version): $($sysPy.Exe)"
        if (-not (Test-Path -LiteralPath $venvPython)) {
            Write-Host "Creating virtual environment at $venvDir..."
            $venvArgs = @($sysPy.Args + @('-m', 'venv', $venvDir))
            & $sysPy.Exe @venvArgs
            if ($LASTEXITCODE -ne 0) {
                throw "Failed to create virtual environment with Python."
            }
        } else {
            Write-Host "Reusing existing virtual environment at $venvDir"
        }

        Write-Host "Installing locked dependencies with pip..."
        & $venvPython -m pip install --disable-pip-version-check -r $lockFile
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to install dependencies from $lockFile using pip."
        }
    }

    if (-not (Test-Path -LiteralPath $venvPythonW)) {
        throw "Windowless Python executable missing after setup: $venvPythonW"
    }

    $priorPythonPath = $env:PYTHONPATH
    try {
        $env:PYTHONPATH = Join-Path $InstallDir 'src'
        & $venvPython -c "import audioflow; print(audioflow.__file__)" | Out-Null
        if ($LASTEXITCODE -ne 0) {
            throw "Verification import of 'audioflow' failed."
        }
    } finally {
        $env:PYTHONPATH = $priorPythonPath
    }
} elseif (-not (Test-Path -LiteralPath $venvPythonW)) {
    throw "Virtual environment pythonw.exe not found at $venvPythonW (run without -SkipDependencies first)."
}

if (-not (Test-Path -LiteralPath $iconPath)) {
    if ((Test-Path -LiteralPath $iconScript) -and (Test-Path -LiteralPath $venvPython)) {
        Write-Host "Generating application icon at $iconPath..."
        & $venvPython $iconScript
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to generate application icon."
        }
    } else {
        throw "Application icon not found at $iconPath"
    }
}

$shortcutPath = $null
if (-not $SkipShortcut) {
    if ([string]::IsNullOrWhiteSpace($ShortcutDir)) {
        $ShortcutDir = Resolve-DesktopDirectory
    }
    if (-not (Test-Path -LiteralPath $ShortcutDir)) {
        New-Item -ItemType Directory -Path $ShortcutDir -Force | Out-Null
    }
    $ShortcutDir = (Resolve-Path -Path $ShortcutDir).Path
    $shortcutPath = Join-Path $ShortcutDir "$ShortcutName.lnk"

    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $venvPythonW
    $shortcut.Arguments = '"' + $launcherPath + '"'
    $shortcut.WorkingDirectory = $InstallDir
    $shortcut.IconLocation = "$iconPath,0"
    $shortcut.WindowStyle = 1
    $shortcut.Description = "AudioFlow - Wispr-First Companion & Offline Meeting Transcriber"
    $shortcut.Save()
    Write-Host "Desktop shortcut ready: $shortcutPath"
}

if ($VerifyLaunch) {
    Write-Host "Verifying AudioFlow GUI smoke launch..."
    $proc = Start-Process -FilePath $venvPythonW -ArgumentList ('"' + $launcherPath + '" --smoke-gui') -WorkingDirectory $InstallDir -PassThru
    $exited = $proc.WaitForExit(30000)
    if (-not $exited) {
        try {
            $proc.Kill()
        } catch {
        }
        throw "AudioFlow GUI smoke launch timed out after 30s."
    }
    if ($proc.ExitCode -ne 0) {
        throw "AudioFlow GUI smoke launch exited with code $($proc.ExitCode)."
    }
    Write-Host "GUI smoke launch passed (exit code 0)."
}

[PSCustomObject]@{
    InstallDir   = $InstallDir
    VenvPythonW  = $venvPythonW
    Launcher     = $launcherPath
    IconPath     = $iconPath
    ShortcutPath = $shortcutPath
} | Format-List
