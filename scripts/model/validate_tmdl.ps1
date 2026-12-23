<#
    Parse the semantic model's TMDL with Microsoft's Tabular Object Model, the same
    serializer Power BI uses, and print what it found. Fails on any TMDL error.

        powershell -NoProfile -ExecutionPolicy Bypass -File scripts\model\validate_tmdl.ps1

    TOM comes from the SSMS 22 install (Microsoft.AnalysisServices.Tabular.dll).
#>
param(
    [string]$Definition = (Join-Path $PSScriptRoot '..\..\powerbi\MineralProduction.SemanticModel\definition'),
    [string]$TomDir = 'C:\Program Files\Microsoft SQL Server Management Studio 22\Release\Common7\IDE'
)
$ErrorActionPreference = 'Stop'
$Definition = (Resolve-Path $Definition).Path

# Resolve TOM's dependencies from its own folder.
$resolver = [System.ResolveEventHandler] {
    param($s, $e)
    $name = (New-Object System.Reflection.AssemblyName($e.Name)).Name
    $candidate = Join-Path $TomDir "$name.dll"
    if (Test-Path $candidate) { return [System.Reflection.Assembly]::LoadFrom($candidate) }
    return $null
}
[System.AppDomain]::CurrentDomain.add_AssemblyResolve($resolver)
$tom = [System.Reflection.Assembly]::LoadFrom((Join-Path $TomDir 'Microsoft.AnalysisServices.Tabular.dll'))
$serializer = $tom.GetType('Microsoft.AnalysisServices.Tabular.TmdlSerializer')
if (-not $serializer) { throw "TmdlSerializer not found in $($tom.FullName)" }
Write-Host "TOM: $($tom.GetName().Version)"

try {
    $db = $serializer.GetMethod('DeserializeDatabaseFromFolder', [type[]]@([string])).Invoke($null, @($Definition))
} catch {
    $inner = $_.Exception
    while ($inner.InnerException) { $inner = $inner.InnerException }
    Write-Host "TMDL ERROR: $($inner.GetType().Name): $($inner.Message)" -ForegroundColor Red
    exit 1
}

$m = $db.Model
$measures = 0; foreach ($t in $m.Tables) { $measures += $t.Measures.Count }
Write-Host "database '$($db.Name)', compatibility level $($db.CompatibilityLevel)"
Write-Host "tables: $($m.Tables.Count), measures: $measures, relationships: $($m.Relationships.Count), expressions: $($m.Expressions.Count)"
foreach ($t in $m.Tables) {
    $kind = ($t.Partitions | ForEach-Object { $_.SourceType }) -join ','
    Write-Host ("  {0,-16} columns {1,2}  measures {2,2}  partition {3}  dataCategory {4}" -f $t.Name, $t.Columns.Count, $t.Measures.Count, $kind, $t.DataCategory)
}
$undocumented = @()
foreach ($t in $m.Tables) { foreach ($x in $t.Measures) { if (-not $x.Description) { $undocumented += "$($t.Name)[$($x.Name)]" } } }
if ($undocumented) { Write-Host "measures without a description: $($undocumented -join ', ')" -ForegroundColor Yellow }
else { Write-Host "every measure has a description" }
