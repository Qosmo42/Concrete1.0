[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $OutputDirectory,
    [ValidatePattern('^[0-9a-fA-F]{7,40}$|^HEAD$')]
    [string] $Revision = 'HEAD'
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$commit = git -C $root rev-parse --verify "$Revision^{commit}"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo resolver el commit.' }
$directory = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$name = "AHDH-Windows-$($commit.Substring(0,12)).zip"
$archive = Join-Path $directory $name
$receipt = "$archive.sha256"
if ((Test-Path -LiteralPath $archive) -or (Test-Path -LiteralPath $receipt)) {
    throw 'La distribución ya existe en este directorio.'
}

git -C $root archive --format=zip --prefix=AHDH/ "--output=$archive" $commit
if ($LASTEXITCODE -ne 0) { throw 'Git no pudo crear la distribución.' }
$hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash *$name" | Set-Content -LiteralPath $receipt -Encoding ascii
[pscustomobject]@{ Archive = $archive; SHA256 = $hash; Commit = $commit }
