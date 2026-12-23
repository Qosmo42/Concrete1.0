<#
.SYNOPSIS
  Runs READ-ONLY DAX queries against a local Power BI Desktop instance (local Analysis Services)
  using the ADOMD client that ships with Power BI Desktop.

.DESCRIPTION
  Input : -Server localhost:PORT  -Database GUID  -QueryFile path.dax  [-MaxRows N] [-AdomdDir dir]
  Output: JSON on stdout: {"ok":bool,"columns":[...],"rows":[[...]],"truncated":bool,"error":null|string,"elapsedMs":n}

  Safety guarantees:
   * Only local servers (localhost / 127.0.0.1) are accepted.
   * Rejects any query that does not start with EVALUATE / DEFINE (after stripping comments).
   * No TMSL / XMLA write operations, nothing is published.
   * Connection strings, tokens and credentials are never logged (only localhost:port is used).
#>
param(
  [Parameter(Mandatory=$true)][string]$Server,
  [Parameter(Mandatory=$true)][string]$Database,
  [Parameter(Mandatory=$true)][string]$QueryFile,
  [int]$MaxRows = 200,
  [int]$TimeoutSec = 120,
  [string]$AdomdDir = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$sw = [System.Diagnostics.Stopwatch]::StartNew()
function Out-Result($obj) {
  # Write raw UTF-8 bytes (no BOM) so redirected/piped output is not re-encoded by the console code page.
  $json = $obj | ConvertTo-Json -Depth 6 -Compress
  $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($json)
  $stdout = [Console]::OpenStandardOutput()
  $stdout.Write($bytes, 0, $bytes.Length)
  $stdout.Flush()
}
try {
  if ($Server -notmatch '^(localhost|127\.0\.0\.1):\d+$') { throw "Only local servers (localhost:port) are allowed. Received: $Server" }
  $q = [System.IO.File]::ReadAllText($QueryFile, [System.Text.Encoding]::UTF8)
  $stripped = [regex]::Replace($q, '(?s)/\*.*?\*/', '')
  $stripped = [regex]::Replace($stripped, '(?m)(//|--).*$', '').Trim()
  if ($stripped -notmatch '^(?i)(EVALUATE|DEFINE)\b') { throw 'Query rejected: only queries starting with EVALUATE or DEFINE (read-only) are accepted.' }

  if (-not $AdomdDir) {
    $p = Get-Process PBIDesktop -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1
    if ($p) { $AdomdDir = Split-Path $p.Path -Parent }
  }
  $dll = Join-Path $AdomdDir 'Microsoft.PowerBI.AdomdClient.dll'
  if (-not (Test-Path $dll)) { throw "Microsoft.PowerBI.AdomdClient.dll not found (AdomdDir='$AdomdDir'). Pass -AdomdDir with the Power BI Desktop bin folder." }
  [AppDomain]::CurrentDomain.add_AssemblyResolve({
      param($s, $a)
      $n = (New-Object System.Reflection.AssemblyName($a.Name)).Name + '.dll'
      $c = Join-Path $AdomdDir $n
      if (Test-Path $c) { return [System.Reflection.Assembly]::LoadFrom($c) }
  }) | Out-Null
  [System.Reflection.Assembly]::LoadFrom($dll) | Out-Null

  $cs = "Data Source=$Server;Initial Catalog=$Database;Application Name=pbi-validation-agent"
  $conn = New-Object Microsoft.AnalysisServices.AdomdClient.AdomdConnection($cs)
  $conn.Open()
  try {
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = $q
    $cmd.CommandTimeout = $TimeoutSec
    $rd = $cmd.ExecuteReader()
    $cols = @(); for ($i = 0; $i -lt $rd.FieldCount; $i++) { $cols += $rd.GetName($i) }
    $rows = New-Object System.Collections.ArrayList
    $trunc = $false
    while ($rd.Read()) {
      if ($rows.Count -ge $MaxRows) { $trunc = $true; break }
      $r = @(); for ($i = 0; $i -lt $rd.FieldCount; $i++) {
        $v = $rd.GetValue($i)
        if ($v -is [DBNull]) { $r += $null }
        elseif ($v -is [datetime]) { $r += $v.ToString('o') }
        elseif ($v -is [double] -or $v -is [decimal] -or $v -is [int] -or $v -is [long] -or $v -is [bool]) { $r += $v }
        else { $r += [string]$v }
      }
      [void]$rows.Add($r)
    }
    $rd.Close()
  } finally { $conn.Close() }
  Out-Result @{ ok = $true; columns = $cols; rows = $rows; truncated = $trunc; error = $null; elapsedMs = $sw.ElapsedMilliseconds }
} catch {
  Out-Result @{ ok = $false; columns = @(); rows = @(); truncated = $false; error = $_.Exception.Message; elapsedMs = $sw.ElapsedMilliseconds }
}
