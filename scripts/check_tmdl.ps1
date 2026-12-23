<#
.SYNOPSIS
  Validates a TMDL folder with Microsoft's own deserializer (TmdlSerializer from the AMO assemblies that ship with
  Power BI Desktop). Read-only: it only parses the folder in memory.

  Output (stdout, JSON): {"ok":bool,"tables":n,"measures":n,"relationships":n,"error":null|string}
#>
param(
  [Parameter(Mandatory=$true)][string]$DefinitionDir,
  [string]$BinDir = ''
)
$ErrorActionPreference = 'Stop'
function Out-Result($obj) {
  $json = $obj | ConvertTo-Json -Depth 5 -Compress
  $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($json)
  $o = [Console]::OpenStandardOutput(); $o.Write($bytes, 0, $bytes.Length); $o.Flush()
}
try {
  if (-not $BinDir) {
    # 1) a running Desktop, 2) the Store package location, 3) classic installer folders
    $p = Get-Process PBIDesktop -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1
    if ($p) { $BinDir = Split-Path $p.Path -Parent }
  }
  if (-not $BinDir) {
    $pkg = Get-AppxPackage -Name 'Microsoft.MicrosoftPowerBIDesktop' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($pkg -and $pkg.InstallLocation) { $BinDir = Join-Path $pkg.InstallLocation 'bin' }
  }
  if (-not $BinDir) {
    foreach ($c in 'C:\Program Files\Microsoft Power BI Desktop\bin', 'C:\Program Files (x86)\Microsoft Power BI Desktop\bin') {
      if (Test-Path $c) { $BinDir = $c; break }
    }
  }
  if (-not $BinDir -or -not (Test-Path (Join-Path $BinDir 'Microsoft.AnalysisServices.Server.Tabular.dll'))) {
    # Not a model error: the check simply cannot run here. The caller reports it as "not run", never as a failure.
    Out-Result @{ ok = $false; unavailable = $true; tables = 0; measures = 0; relationships = 0; error = "Power BI Desktop AMO assemblies not found (BinDir='$BinDir')." }
    return
  }
  [AppDomain]::CurrentDomain.add_AssemblyResolve({
      param($s, $a)
      $n = (New-Object System.Reflection.AssemblyName($a.Name)).Name + '.dll'
      $c = Join-Path $BinDir $n
      if (Test-Path $c) { return [System.Reflection.Assembly]::LoadFrom($c) }
  }) | Out-Null
  $ser = $null
  foreach ($f in 'Microsoft.AnalysisServices.Server.Tabular.dll', 'Microsoft.PowerBI.Tabular.dll') {
    try { [System.Reflection.Assembly]::LoadFrom((Join-Path $BinDir $f)) | Out-Null } catch { continue }
    try { $ser = [Microsoft.AnalysisServices.Tabular.TmdlSerializer]; if ($ser) { break } } catch { $ser = $null }
  }
  if (-not $ser) { throw 'TmdlSerializer type not found in the AMO assemblies of this Power BI Desktop build.' }
  $db = $ser::DeserializeDatabaseFromFolder($DefinitionDir)
  $nm = 0; foreach ($t in $db.Model.Tables) { $nm += $t.Measures.Count }
  Out-Result @{ ok = $true; tables = $db.Model.Tables.Count; measures = $nm; relationships = $db.Model.Relationships.Count; error = $null }
} catch {
  $m = $_.Exception.Message
  if ($_.Exception.InnerException) { $m += ' | ' + $_.Exception.InnerException.Message }
  Out-Result @{ ok = $false; tables = 0; measures = 0; relationships = 0; error = $m }
}
