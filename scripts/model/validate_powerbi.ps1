<#
    Check the refreshed Power BI model against the warehouse.

        powershell -NoProfile -ExecutionPolicy Bypass -File scripts\model\validate_powerbi.ps1

    Run while powerbi\MineralProduction.pbip is open in Power BI Desktop and has
    been refreshed. Finds the Analysis Services engine Desktop runs locally,
    evaluates the model's own measures with DAX, and compares them with:
      * the totals the build computed in SQL (output\validation-expected.json)
      * the number of fact rows in PUF counties, counted in SQL now
    Writes output\powerbi-validation.json and exits non-zero on any mismatch.
    ADOMD.NET comes from the SSMS 22 install.
#>
param(
    [string]$AdomdDir = 'C:\Program Files\Microsoft SQL Server Management Studio 22\Release\Common7\IDE',
    [string]$SqlServer = 'localhost'
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

$resolver = [System.ResolveEventHandler] {
    param($s, $e)
    $name = (New-Object System.Reflection.AssemblyName($e.Name)).Name
    $candidate = Join-Path $AdomdDir "$name.dll"
    if (Test-Path $candidate) { return [System.Reflection.Assembly]::LoadFrom($candidate) }
    return $null
}
[System.AppDomain]::CurrentDomain.add_AssemblyResolve($resolver)
[void][System.Reflection.Assembly]::LoadFrom((Join-Path $AdomdDir 'Microsoft.AnalysisServices.AdomdClient.dll'))

# The engine Desktop started for the open file writes its port here.
$ws = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Microsoft\Power BI Desktop\AnalysisServicesWorkspaces') -Directory |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $ws) { throw 'No Power BI Desktop workspace found: is the project open in Power BI Desktop?' }
$port = (Get-Content (Join-Path $ws.FullName 'Data\msmdsrv.port.txt') -Raw -Encoding Unicode).Trim()

$cn = New-Object Microsoft.AnalysisServices.AdomdClient.AdomdConnection "Data Source=localhost:$port"
$cn.Open()
$cmd = $cn.CreateCommand(); $cmd.CommandText = 'SELECT [CATALOG_NAME] FROM $SYSTEM.DBSCHEMA_CATALOGS'
$r = $cmd.ExecuteReader(); [void]$r.Read(); $catalog = $r.GetString(0); $r.Close()
$cn.ChangeDatabase($catalog)

$expected = Get-Content (Join-Path $root 'output\validation-expected.json') -Raw | ConvertFrom-Json
$year = [int]$expected.last_full_year
$dax = @"
EVALUATE ROW (
    "oil_bbl_all", [Oil (BBL)],
    "cond_bbl_all", [Condensate (BBL)],
    "gas_well_gas_mcf_all", [Gas Well Gas (MCF)],
    "casinghead_gas_mcf_all", [Casinghead Gas (MCF)],
    "boe_all", [BOE],
    "boe_last_full_year", CALCULATE ( [BOE], 'Date'[Year] = $year ),
    "fact_rows", COUNTROWS ( Production ),
    "dq_rules", COUNTROWS ( 'DQ Rules' ),
    "latest_complete_month", FORMAT ( [Latest Complete Month], "yyyy-mm" )
)
"@
$cmd = $cn.CreateCommand(); $cmd.CommandText = $dax
$r = $cmd.ExecuteReader(); [void]$r.Read()
$model = @{}
for ($i = 0; $i -lt $r.FieldCount; $i++) { $model[($r.GetName($i) -replace '^\[|\]$', '')] = $r.GetValue($i) }
$r.Close(); $cn.Close()

$sql = New-Object System.Data.SqlClient.SqlConnection "Server=$SqlServer;Database=MineralAnalytics;Integrated Security=SSPI"
$sql.Open()
$c = $sql.CreateCommand(); $c.CommandText = 'SELECT COUNT_BIG(*) FROM dw.v_model_production'; $factRows = [long]$c.ExecuteScalar()
$c = $sql.CreateCommand(); $c.CommandText = 'SELECT COUNT(*) FROM dw.v_model_dq_rules'; $dqRules = [int]$c.ExecuteScalar()
$c = $sql.CreateCommand(); $c.CommandText = "SELECT FORMAT(latest_complete_month, 'yyyy-MM') FROM dw.data_currency"; $lcm = [string]$c.ExecuteScalar()
$sql.Close()

$checks = @()
function Add-Check($name, $sqlValue, $modelValue, $tolerance) {
    $ok = if ($tolerance -eq $null) { "$sqlValue" -eq "$modelValue" } else { [math]::Abs([double]$sqlValue - [double]$modelValue) -le $tolerance }
    $script:checks += [ordered]@{ check = $name; sql = $sqlValue; model = $modelValue; match = [bool]$ok }
}
foreach ($k in 'oil_bbl_all', 'cond_bbl_all', 'gas_well_gas_mcf_all', 'casinghead_gas_mcf_all') {
    Add-Check $k ([long]$expected.expected.$k) ([long]$model[$k]) 0
}
Add-Check 'boe_all' ([double]$expected.expected.boe_all) ([math]::Round([double]$model['boe_all'], 2)) 0.01
Add-Check "boe_$year" ([double]$expected.expected.boe_last_full_year) ([math]::Round([double]$model['boe_last_full_year'], 2)) 0.01
Add-Check 'fact_rows_puf_counties' $factRows ([long]$model['fact_rows']) 0
Add-Check 'dq_rules' $dqRules ([int]$model['dq_rules']) 0
Add-Check 'latest_complete_month' $lcm ([string]$model['latest_complete_month']) $null

$desktop = (Get-Item 'C:\Program Files\Microsoft Power BI Desktop\bin\PBIDesktop.exe').VersionInfo.ProductVersion
$out = [ordered]@{
    checked_utc     = (Get-Date).ToUniversalTime().ToString('s') + 'Z'
    desktop_version = ($desktop -split ' ')[0]
    engine          = "localhost:$port"
    checks          = $checks
}
$out | ConvertTo-Json -Depth 4 | Out-File -FilePath (Join-Path $root 'output\powerbi-validation.json') -Encoding utf8
foreach ($ch in $checks) { Write-Host ("{0,-24} sql={1,-20} model={2,-20} {3}" -f $ch.check, $ch.sql, $ch.model, $(if ($ch.match) { 'match' } else { 'MISMATCH' })) }
if ($checks | Where-Object { -not $_.match }) { exit 1 }
