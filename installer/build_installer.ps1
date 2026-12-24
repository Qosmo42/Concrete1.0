$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "installer\release"
if (Test-Path $outDir) { Remove-Item -Recurse -Force $outDir }
New-Item -ItemType Directory -Path $outDir | Out-Null

$stageDir = Join-Path $env:TEMP "zmax_pets_stage"
if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
New-Item -ItemType Directory -Path $stageDir | Out-Null

Write-Host "Staging files for ZMAX Pets Installer..."
$copyFiles = @(
    "ZMAX_Pets.exe", "ZMAX.jar",
    "LICENSE", "settings.properties", "window.conf", "titles.conf",
    ".current_character", "launch.bat"
)
foreach ($f in $copyFiles) {
    if ($f -eq "ZMAX_Pets.exe" -and (Test-Path "$env:TEMP\zmax_pyi_dist\ZMAX_Pets.exe")) {
        Copy-Item -Force "$env:TEMP\zmax_pyi_dist\ZMAX_Pets.exe" (Join-Path $stageDir "ZMAX_Pets.exe")
        continue
    }
    $src = Join-Path $root $f
    if (Test-Path $src) { Copy-Item -Force $src $stageDir }
}

$copyDirs = @("assets", "conf", "img", "lib", "characters")
foreach ($d in $copyDirs) {
    $src = Join-Path $root $d
    if (Test-Path $src) {
        robocopy $src (Join-Path $stageDir $d) /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
    }
}

$zipPath = Join-Path $outDir "ZMAX_Pets_Data.zip"
Write-Host "Creating ZMAX_Pets_Data.zip..."
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
python -c "
import os, zipfile
stage = r'$stageDir'
out_zip = r'$zipPath'
with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for r, dirs, files in os.walk(stage):
        for fn in files:
            full = os.path.join(r, fn)
            rel = os.path.relpath(full, stage)
            zf.write(full, rel)
print('ZIP created:', os.path.getsize(out_zip))
"

Write-Host "Compiling ZMAX_Pets_Setup.exe..."
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$setupExe = Join-Path $outDir "ZMAX_Pets_Setup.exe"
$icon = Join-Path $root "assets\zmax_pets.ico"
$csFile = Join-Path $root "installer\ZMAXPetsInstaller.cs"

& $csc /nologo /target:winexe /out:$setupExe /win32icon:$icon `
    /r:System.Windows.Forms.dll `
    /r:System.Drawing.dll `
    /r:System.IO.Compression.dll `
    /r:System.IO.Compression.FileSystem.dll `
    /r:Microsoft.CSharp.dll `
    $csFile

Remove-Item -Recurse -Force $stageDir
Write-Host "INSTALLER READY at: $setupExe"
Get-ChildItem $outDir | Select-Object Name, @{Name='SizeMB';Expression={[math]::Round($_.Length/1MB,2)}} | Format-Table -AutoSize
