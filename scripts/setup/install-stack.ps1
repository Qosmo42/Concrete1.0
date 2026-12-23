<#
    One-time, elevated install of the stack this project runs on.

        Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File <this file>'

    Installs, in order (each step is skipped if already present):
      1. SQL Server 2025 Enterprise Developer (free), Database Engine only,
         default instance, Windows authentication only, max server memory
         4096 MB, the invoking user as sysadmin.
      2. Power BI Desktop, from download.microsoft.com, signature checked.
      3. sqlcmd (go-sqlcmd) and SQL Server Management Studio 22, through winget.

    Progress is appended as one JSON object per line to logs\install-status.jsonl
    and the full transcript goes to logs\install-stack.transcript.txt.
    Windows PowerShell 5.1 syntax throughout.
#>
param(
    [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
    [string]$User = "$env:USERDOMAIN\$env:USERNAME"
)

$ErrorActionPreference = 'Continue'
$logs = Join-Path $Root 'logs'
$inst = Join-Path $Root 'installers'
New-Item -ItemType Directory -Force $logs, $inst | Out-Null
$statusFile = Join-Path $logs 'install-status.jsonl'
Start-Transcript -Path (Join-Path $logs 'install-stack.transcript.txt') -Append | Out-Null

function Write-Status([string]$Step, [bool]$Ok, [string]$Msg) {
    $o = [ordered]@{ time = (Get-Date).ToString('s'); step = $Step; ok = $Ok; msg = $Msg }
    ($o | ConvertTo-Json -Compress) | Add-Content -Path $statusFile -Encoding UTF8
    Write-Host "[$Step] ok=$Ok $Msg"
}

function Invoke-SqlBatches([string]$Server, [string]$Database, [string]$Script) {
    $cs = "Server=$Server;Database=$Database;Integrated Security=SSPI;Connect Timeout=30"
    $cn = New-Object System.Data.SqlClient.SqlConnection $cs
    $cn.Open()
    try {
        foreach ($batch in ([regex]::Split($Script, '(?im)^\s*GO\s*$'))) {
            if ($batch.Trim().Length -eq 0) { continue }
            $cmd = $cn.CreateCommand(); $cmd.CommandText = $batch; $cmd.CommandTimeout = 600
            [void]$cmd.ExecuteNonQuery()
        }
    } finally { $cn.Close() }
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Status 'start' $isAdmin "user=$User root=$Root elevated=$isAdmin"
if (-not $isAdmin) { Write-Status 'abort' $false 'not elevated'; Stop-Transcript | Out-Null; exit 1 }

# ------------------------------------------------------------------ 1. SQL Server
if (Get-Service -Name 'MSSQLSERVER' -ErrorAction SilentlyContinue) {
    Write-Status 'sql' $true 'MSSQLSERVER already installed, skipped'
} else {
    try {
        # The SQL Server 2022 Developer bootstrapper (the one winget's
        # Microsoft.SQLServer.2022.Developer manifest still points to) was retired
        # by Microsoft: it now stops with "This version of the installer is no
        # longer supported". The free developer edition offered today is SQL
        # Server 2025 Enterprise Developer, from Microsoft's SQL Server downloads page.
        $ssei = Join-Path $inst 'SQL2025-SSEI-EntDev.exe'
        $sseiUrl = 'https://go.microsoft.com/fwlink/?linkid=2344711&clcid=0x409&culture=en-us&country=us'
        if (-not (Test-Path $ssei)) { Invoke-WebRequest -Uri $sseiUrl -OutFile $ssei -UseBasicParsing }
        $sig = Get-AuthenticodeSignature $ssei
        if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw "SSEI signature not valid: $($sig.Status)" }
        Write-Status 'sql-bootstrapper' $true "signature ok, $((Get-Item $ssei).VersionInfo.ProductVersion)"

        $media = Join-Path $inst 'sql2025-media'
        $p = Start-Process -FilePath $ssei -ArgumentList "/Action=Download /MediaPath=`"$media`" /MediaType=CAB /Quiet" -Wait -PassThru
        $pkg = Get-ChildItem $media -Filter 'SQLServer2025*.exe' -Recurse | Select-Object -First 1
        if (-not $pkg) { $pkg = Get-ChildItem $media -Filter '*.exe' -Recurse | Select-Object -First 1 }
        if (-not $pkg) { throw "media download produced no package (exit $($p.ExitCode))" }
        Write-Status 'sql-media' $true $pkg.FullName

        $setupDir = Join-Path $inst 'sql2025-setup'
        $p = Start-Process -FilePath $pkg.FullName -ArgumentList "/q /x:`"$setupDir`"" -Wait -PassThru
        if (-not (Test-Path (Join-Path $setupDir 'setup.exe'))) { throw "extract failed (exit $($p.ExitCode))" }

        $setupArgs = @(
            '/Q', '/ACTION=Install', '/FEATURES=SQLENGINE', '/INSTANCENAME=MSSQLSERVER',
            "/SQLSYSADMINACCOUNTS=`"$User`"", '/SQLMAXMEMORY=4096', '/SQLMINMEMORY=0',
            '/TCPENABLED=1', '/UPDATEENABLED=False', '/IACCEPTSQLSERVERLICENSETERMS'
        ) -join ' '
        $p = Start-Process -FilePath (Join-Path $setupDir 'setup.exe') -ArgumentList $setupArgs -Wait -PassThru
        $svc = Get-Service -Name 'MSSQLSERVER' -ErrorAction SilentlyContinue
        if (-not $svc) { throw "setup.exe exit $($p.ExitCode), no MSSQLSERVER service" }
        Write-Status 'sql' $true "setup exit $($p.ExitCode), service $($svc.Status)"
    } catch { Write-Status 'sql' $false $_.Exception.Message }
}

# Max server memory is also asserted here in case the instance pre-existed.
try {
    $q = "EXEC sp_configure 'show advanced options', 1; RECONFIGURE; EXEC sp_configure 'max server memory (MB)', 4096; RECONFIGURE;"
    Invoke-SqlBatches 'localhost' 'master' $q
    Write-Status 'sql-maxmem' $true '4096 MB'
} catch { Write-Status 'sql-maxmem' $false $_.Exception.Message }

# ------------------------------------------------------------------ 2. Power BI Desktop
# winget's manifest hash goes stale whenever Microsoft replaces the installer
# (winget refuses a hash mismatch when elevated), so the installer is downloaded
# from download.microsoft.com and its Authenticode signature is checked instead.
$pbiExe = Join-Path $inst 'PBIDesktopSetup_x64.exe'
$pbiInstalled = Test-Path 'C:\Program Files\Microsoft Power BI Desktop\bin\PBIDesktop.exe'
if ($pbiInstalled) {
    Write-Status 'powerbi' $true 'already installed, skipped'
} elseif (Test-Path $pbiExe) {
    try {
        $sig = Get-AuthenticodeSignature $pbiExe
        if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw "bad signature: $($sig.Status)" }
        $p = Start-Process -FilePath $pbiExe -ArgumentList '-q -norestart ACCEPT_EULA=1' -Wait -PassThru
        $ok = Test-Path 'C:\Program Files\Microsoft Power BI Desktop\bin\PBIDesktop.exe'
        Write-Status 'powerbi' $ok "exit $($p.ExitCode), $((Get-Item $pbiExe).VersionInfo.ProductVersion)"
    } catch { Write-Status 'powerbi' $false $_.Exception.Message }
} else { Write-Status 'powerbi' $false "download PBIDesktopSetup_x64.exe from Microsoft into $inst first" }

# ------------------------------------------------------------------ 3. Tools
foreach ($id in 'Microsoft.Sqlcmd', 'Microsoft.SQLServerManagementStudio.22') {
    try {
        $out = & winget install --id $id --exact --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
        $code = $LASTEXITCODE
        $tail = (($out | Where-Object { $_ -match '\S' -and $_ -notmatch '^\s*[-\\|/]\s*$' }) | Select-Object -Last 2) -join ' / '
        # -1978335189 = already installed, no upgrade available
        Write-Status "winget:$id" (($code -eq 0) -or ($code -eq -1978335189)) "exit $code $tail"
    } catch { Write-Status "winget:$id" $false $_.Exception.Message }
}

Write-Status 'done' $true 'install-stack finished'
Stop-Transcript | Out-Null
