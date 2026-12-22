<#
.SYNOPSIS
  Builds the Python 3.12 Lambda bundle in dist-lambda\ for SAM (CodeUri ..\dist-lambda).

.DESCRIPTION
  1. Resolves the repo root (parent of this script's folder) and checks that
     pyproject.toml, uv.lock, the Lambda entry modules under app\ and
     fixtures\ exist.
  2. Recreates dist-lambda\ from scratch.
  3. Exports the locked runtime dependencies (no dev group, no project itself).
  4. Installs them as Linux arm64 / CPython 3.12 wheels (Lambda architecture)
     into dist-lambda\ with --only-binary :all: so nothing host-compiled can
     sneak in.
  5. Copies app\ into dist-lambda\app and fixtures\ into dist-lambda\fixtures,
     removes the temporary requirements file and prints the total unzipped
     bundle size.

  Layout produced (the zip SAM packages is this folder's contents at its root):

    dist-lambda\app\__init__.py
    dist-lambda\app\api\lambda_handler.py   -> handler  app.api.lambda_handler.handler
    dist-lambda\app\worker\evaluate.py      -> handler  app.worker.evaluate.handler
    dist-lambda\app\worker\alert.py         -> handler  app.worker.alert.handler
    dist-lambda\fixtures\                   (JSON fixtures read by app/fixtures.py at /var/task/fixtures)
    dist-lambda\<third-party packages>\     (zipped at the bundle root)

  Commands used (verified against uv 0.12.0 on Windows):

    uv export --frozen --no-dev --no-emit-project --no-hashes `
      --prune boto3 --prune botocore -o dist-lambda\requirements.txt

    uv pip install --target dist-lambda `
      --python-platform aarch64-unknown-linux-gnu --python-version 3.12 `
      --only-binary :all: -r dist-lambda\requirements.txt

  Notes on the flags:
  - This uv (0.12.0) has no `--no-install-package` on `uv pip install`, and
    `uv pip install --target` stays inside the target directory. Instead of
    filtering requirements.txt in PowerShell, `uv export --prune boto3
    --prune botocore` drops boto3/botocore and their exclusive transitive
    dependencies from the export, so the Lambda python3.12 runtime's provided
    boto3 is used and the bundle stays well under the Lambda size limits.
    (If a future uv changes `--prune`, `--no-emit-package boto3
    --no-emit-package botocore` also works but leaves small orphan deps.)
  - `aarch64-unknown-linux-gnu` is the Lambda arm64 (manylinux aarch64) target.
    `--only-binary :all:` allows wheels only (no source builds on the host),
    and `--python-version 3.12` matches the `python3.12` runtime in
    infra\template.yaml. If a dependency ships no manylinux aarch64 wheel for
    3.12, the install fails loudly instead of producing a broken bundle.
  - `--frozen` means uv.lock is authoritative: run `uv lock` after editing
    pyproject.toml and commit uv.lock.

  Nothing here runs at import/build time; run it from anywhere (paths resolve
  from the repo root = parent of this script's folder):

    .\scripts\build-lambda.ps1

.EXAMPLE
  .\scripts\build-lambda.ps1
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Stop-Build {
  param([string]$Message)
  Write-Host ""
  Write-Host "BUILD FAILED: $Message" -ForegroundColor Red
  exit 1
}

function Write-Step {
  param([string]$Message)
  Write-Host "[build-lambda] $Message" -ForegroundColor DarkGray
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $repoRoot "dist-lambda"

# 0. Locate uv: PATH first, then the default per-user install location.
$uvCommand = Get-Command uv -ErrorAction SilentlyContinue
if ($uvCommand) {
  $uv = $uvCommand.Source
}
else {
  $uvFallback = Join-Path $env:USERPROFILE ".local\bin\uv.exe"
  if (Test-Path $uvFallback -PathType Leaf) {
    $uv = $uvFallback
  }
  else {
    Stop-Build "uv was not found on PATH. Install uv (https://docs.astral.sh/uv/) and re-run .\scripts\build-lambda.ps1"
  }
}

# 1. Fail loudly and early when the Python project is not there.
$missing = @()
if (-not (Test-Path (Join-Path $repoRoot "pyproject.toml") -PathType Leaf)) { $missing += "pyproject.toml" }
if (-not (Test-Path (Join-Path $repoRoot "app") -PathType Container)) { $missing += "app\" }
if (-not (Test-Path (Join-Path $repoRoot "fixtures") -PathType Container)) { $missing += "fixtures\" }
if ($missing.Count -gt 0) {
  Stop-Build ("Missing {0} under {1} (run from the repo root: .\scripts\build-lambda.ps1)" -f ($missing -join " and "), $repoRoot)
}
if (-not (Test-Path (Join-Path $repoRoot "uv.lock") -PathType Leaf)) {
  Stop-Build "uv.lock not found under $repoRoot. Run 'uv lock' from the repo root (and commit uv.lock), then re-run .\scripts\build-lambda.ps1"
}

$entryFiles = @(
  "app\api\lambda_handler.py",
  "app\worker\evaluate.py",
  "app\worker\alert.py"
)
$missingEntries = @($entryFiles | Where-Object { -not (Test-Path (Join-Path $repoRoot $_) -PathType Leaf) })
if ($missingEntries.Count -gt 0) {
  Stop-Build ("Missing Lambda entry file(s): {0}. Each must exist under app\ and export the handler named in infra\template.yaml." -f ($missingEntries -join ", "))
}

Push-Location $repoRoot
try {
  # 2. Clean output so stale files never get packaged.
  if (Test-Path $outDir) {
    Remove-Item -Path $outDir -Recurse -Force
  }
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null

  # 3. Export locked runtime dependencies. boto3/botocore are pruned because
  #    the python3.12 Lambda runtime already provides them.
  $requirementsFile = Join-Path $outDir "requirements.txt"
  Write-Step "Exporting runtime requirements from uv.lock (no dev group, no project, boto3/botocore pruned)"
  & $uv export --frozen --no-dev --no-emit-project --no-hashes --prune boto3 --prune botocore -o $requirementsFile
  if ($LASTEXITCODE -ne 0) {
    Stop-Build "uv export failed with exit code $LASTEXITCODE (does uv.lock match pyproject.toml? run 'uv lock' and retry)."
  }
  if (-not (Test-Path $requirementsFile -PathType Leaf)) {
    Stop-Build "uv export finished but $requirementsFile was not created."
  }

  # 4. Install Linux arm64 / Python 3.12 wheels into the bundle root.
  Write-Step "Installing dependencies as Linux arm64 wheels for Python 3.12 (wheels only)"
  & $uv pip install --target $outDir --python-platform aarch64-unknown-linux-gnu --python-version 3.12 --only-binary :all: -r $requirementsFile
  if ($LASTEXITCODE -ne 0) {
    Stop-Build "uv pip install failed with exit code $LASTEXITCODE. Check that every dependency publishes a manylinux aarch64 wheel for Python 3.12."
  }

  # uv also writes console-script launchers into bin\; Lambda only imports
  # packages from the bundle root, and cross-platform installs leave host
  # launchers there, so drop them.
  $binOutDir = Join-Path $outDir "bin"
  if (Test-Path $binOutDir) {
    Remove-Item -Path $binOutDir -Recurse -Force
  }

  # 5. Copy the application package and fixtures next to the dependencies and drop build scaffolding.
  Write-Step "Copying app\ and fixtures\ into dist-lambda\"
  Copy-Item -Path (Join-Path $repoRoot "app") -Destination (Join-Path $outDir "app") -Recurse -Force
  Copy-Item -Path (Join-Path $repoRoot "fixtures") -Destination (Join-Path $outDir "fixtures") -Recurse -Force
  Remove-Item -Path $requirementsFile -Force

  # Host-compiled bytecode is Python-version specific; never ship it to Lambda.
  $appOutDir = Join-Path $outDir "app"
  Get-ChildItem -Path $appOutDir -Recurse -Directory -Filter "__pycache__" -Force | Remove-Item -Recurse -Force
  Get-ChildItem -Path $appOutDir -Recurse -File -Include "*.pyc", "*.pyo" -Force | Remove-Item -Force
  $fixturesOutDir = Join-Path $outDir "fixtures"
  Get-ChildItem -Path $fixturesOutDir -Recurse -Directory -Filter "__pycache__" -Force | Remove-Item -Recurse -Force
  Get-ChildItem -Path $fixturesOutDir -Recurse -File -Include "*.pyc", "*.pyo" -Force | Remove-Item -Force

  # 6. Verify the handler modules and required files made it into the bundle.
  foreach ($rel in $entryFiles) {
    if (-not (Test-Path (Join-Path $outDir $rel) -PathType Leaf)) {
      Stop-Build "Expected bundle file dist-lambda\$rel is missing after the build."
    }
  }
  # app/fixtures.py resolves these at /var/task/fixtures inside Lambda.
  $fixtureFiles = @(
    "fixtures\fog-prior.json",
    "fixtures\platform-change.json",
    "fixtures\timetable.json",
    "fixtures\winter-delay-prior.json",
    "fixtures\scenarios\fog-morning-ndls.json",
    "fixtures\scenarios\tight-change-howrah.json",
    "fixtures\scenarios\last-train-home.json",
    "fixtures\scenarios\stale-feed.json",
    "fixtures\scenarios\both-legs-late.json"
  )
  foreach ($rel in $fixtureFiles) {
    if (-not (Test-Path (Join-Path $outDir $rel) -PathType Leaf)) {
      Stop-Build "Expected bundle file dist-lambda\$rel is missing after the build."
    }
  }
  if (Test-Path (Join-Path $outDir "requirements.txt")) {
    Stop-Build "Temporary dist-lambda\requirements.txt was not removed."
  }

  $files = @(Get-ChildItem -Path $outDir -Recurse -File -Force)
  $totalBytes = 0
  if ($files.Count -gt 0) {
    $sum = ($files | Measure-Object -Property Length -Sum).Sum
    if ($null -ne $sum) { $totalBytes = [double]$sum }
  }
  $totalMb = [Math]::Round($totalBytes / 1MB, 1)

  Write-Host ("[build-lambda] Built {0} ({1} files, {2} MB unzipped)" -f $outDir, $files.Count, $totalMb) -ForegroundColor Green
  Write-Host "    handlers: app.api.lambda_handler.handler | app.worker.evaluate.handler | app.worker.alert.handler"
  if ($totalMb -gt 250) {
    Write-Host "    WARNING: bundle exceeds Lambda's 250 MB unzipped limit. Check for accidental large dependencies." -ForegroundColor Yellow
  }
  elseif ($totalMb -gt 200) {
    Write-Host "    note: bundle is getting close to Lambda's 250 MB unzipped limit." -ForegroundColor Yellow
  }
}
finally {
  Pop-Location
}
