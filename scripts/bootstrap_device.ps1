#requires -Version 5.1
[CmdletBinding()]
param(
    [string] $DeviceSerial,
    [switch] $SkipBuild
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Set-PortalSdkPath([string] $Path, [string] $Sdk) {
    # Preserve unrelated Java properties byte-for-byte, including their original line endings.
    $encoding = [Text.Encoding]::GetEncoding(28591)
    $old = if ([IO.File]::Exists($Path)) { [IO.File]::ReadAllText($Path, $encoding) } else { '' }
    $value = [regex]::Replace($Sdk.Replace('\', '/'), '[^\x20-\x7e]', {
        param($m)
        '\u{0:x4}' -f [int][char]$m.Value
    })
    $entry = "sdk.dir=$value"
    $key = [regex]'(?m)^[ \t]*sdk\.dir(?:[ \t=:][^\r\n]*)?(?=\r?$)'
    if ($key.IsMatch($old)) {
        $new = $key.Replace($old, [Text.RegularExpressions.MatchEvaluator]{ $entry })
    } else {
        $separator = if ($old -and !$old.EndsWith([char]10)) { [Environment]::NewLine } else { '' }
        $new = $old + $separator + $entry + [Environment]::NewLine
    }
    if ($new -cne $old) { [IO.File]::WriteAllText($Path, $new, $encoding) }
}

function Invoke-PortalAdb([string[]] $Arguments) {
    & $adb @selector @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "adb $($Arguments -join ' ') failed (exit $LASTEXITCODE)."
    }
}

function Get-PortalStatus([string] $HostDir, [string] $Serial) {
    Push-Location -LiteralPath $HostDir
    try {
        $args = @('run', 'phone-agent', 'ping')
        if ($Serial) { $args += @('-s', $Serial) }
        $raw = & uv @args
        if ($LASTEXITCODE -ne 0) {
            throw "phone-agent ping failed (exit $LASTEXITCODE)."
        }
        return ($raw -join [Environment]::NewLine).Trim() | ConvertFrom-Json
    } finally {
        Pop-Location
    }
}

$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root 'android-portal'
$hostDir = Join-Path $root 'host'
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$sdk = (Resolve-Path -LiteralPath $sdk).ProviderPath
$adb = Join-Path $sdk 'platform-tools\adb.exe'
$selector = @()
if ($DeviceSerial) { $selector = @('-s', $DeviceSerial) }
Set-PortalSdkPath (Join-Path $project 'local.properties') $sdk

if (!$SkipBuild) {
    Push-Location -LiteralPath $project
    try {
        & .\gradlew.bat :app:assembleDebug
        if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug failed (exit $LASTEXITCODE)." }
    } finally {
        Pop-Location
    }
}

$apk = Join-Path $project 'app\build\outputs\apk\debug\app-debug.apk'
if (!(Test-Path -LiteralPath $apk -PathType Leaf)) { throw "Missing APK at $apk." }
$package = 'dev.phoneagent.portal'
$notifComponent = "$package/$package.service.PortalNotificationService"
Invoke-PortalAdb @('install', '-r', $apk)
Invoke-PortalAdb @('shell', 'appops', 'set', $package, 'ACCESS_RESTRICTED_SETTINGS', 'allow')
Invoke-PortalAdb @('shell', 'dumpsys', 'deviceidle', 'whitelist', "+$package")
Invoke-PortalAdb @('shell', 'cmd', 'notification', 'disallow_listener', $notifComponent)
Invoke-PortalAdb @('shell', 'cmd', 'notification', 'allow_listener', $notifComponent)
# MainActivity starts the non-exported PortalForegroundService.
Invoke-PortalAdb @('shell', 'am', 'start', '-W', '-n', "$package/.MainActivity")
Invoke-PortalAdb @('forward', 'tcp:18765', 'tcp:18765')
$row = Invoke-PortalAdb @('shell', 'content', 'query', '--uri', "content://$package/token")
if (($row -join [Environment]::NewLine).Trim() -cnotmatch '^Row: 0 token=([A-Za-z0-9_-]+)$') {
    throw 'Invalid response from the Portal token provider.'
}
$status = Get-PortalStatus $hostDir $DeviceSerial
Write-Host "Portal $($status.version) ready at ws://127.0.0.1:18765 (Android API $($status.sdk_int))."
Write-Host "a11y_connected=$($status.a11y_connected) notif_connected=$($status.notif_connected)"
if (!$status.a11y_connected) {
    Write-Host 'Enable PhoneAgent Portal in Android Settings > Accessibility using the shortcut in the app.'
}
