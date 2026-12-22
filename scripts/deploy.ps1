<#
.SYNOPSIS
  Build and deploy the Fog Mode stack: Python 3.12 API + workers on Lambda (AWS SAM)
  and the Next.js static export on S3 + CloudFront (or S3 static website with
  -WebMode s3-website) (ap-south-1 by default).

.DESCRIPTION
  1. Preflight: uv, node, npm, aws and sam on PATH, `aws sts get-caller-identity`,
     account/region printout and a read-only budget hint.
  2. Quick gate: `uv run pytest -q` from the repo root (skip with -SkipTests).
  3. Builds the Lambda bundle with scripts\build-lambda.ps1 -> dist-lambda\.
  4. From infra\: `sam validate --lint` (falls back to plain `sam validate`),
     then `sam deploy` with the parameter overrides below (picks up
     infra\samconfig.toml), always including WebMode=$WebMode. Empty AlertEmail /
     RailradarKey are omitted so the template defaults ("") apply instead of
     passing an empty value.
  5. Reads the stack outputs (ApiUrl, WebBucketName, WebUrl, plus
     WebDistributionId in cloudfront mode, ...).
  6. Unless -SkipWeb: exports NEXT_PUBLIC_API_BASE (= ApiUrl) and
     NEXT_PUBLIC_SITE_URL (= -SiteUrl, or WebUrl when -SiteUrl is empty) for the
     build, runs `npm install` + `npm run build` in web-next\ (Next.js static
     export -> web-next\out\), syncs web-next\out\ to WebBucket with
     `aws s3 sync --delete`, and invalidates /* on the CloudFront distribution
     (in s3-website mode the same sync runs but there is no CDN cache to
     invalidate).
  7. Prints WebUrl, ApiUrl and the health-check command.

  NEXT_PUBLIC_* values are baked into the static files at build time, which is
  why the web build happens after the stack (and its outputs) exist.

  Requires AWS CLI v2 and the SAM CLI locally (or run from AWS CloudShell, where
  both are preinstalled; the web step also needs node + npm). This script only
  runs when you invoke it; nothing here runs at build time.

.EXAMPLE
  $env:RAILRADAR_KEY = "<key>"; .\scripts\deploy.ps1 -Email you@example.com -Origins "*"

.EXAMPLE
  .\scripts\deploy.ps1 -Email you@example.com -Origins "https://dxxxx.cloudfront.net" -SiteUrl "https://dxxxx.cloudfront.net"

.EXAMPLE
  .\scripts\deploy.ps1 -SkipWeb -SkipTests

.EXAMPLE
  .\scripts\deploy.ps1 -StackName fog-mode-staging -Origins "*" -EnableScheduler false

.EXAMPLE
  .\scripts\deploy.ps1 -Email you@example.com -Origins "*" -WebMode s3-website
#>
[CmdletBinding()]
param(
  [string]$StackName = "fog-mode",
  [string]$Region = "ap-south-1",
  [string]$Email = "",
  [string]$Origins = "*",
  [string]$RailradarKey = $env:RAILRADAR_KEY,
  [ValidateSet("true", "false")]
  [string]$EnableScheduler = "true",
  [ValidateSet("PriceClass_100", "PriceClass_200", "PriceClass_All")]
  [string]$WebPriceClass = "PriceClass_200",
  [ValidateSet("cloudfront", "s3-website")]
  [string]$WebMode = "cloudfront",
  [string]$SiteUrl = "",
  [switch]$SkipWeb,
  [switch]$SkipTests
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Stop-Deploy {
  param([string]$Message)
  Write-Host ""
  Write-Host "DEPLOY ABORTED: $Message" -ForegroundColor Red
  exit 1
}

function Write-Section {
  param([string]$Title)
  Write-Host ""
  Write-Host "== $Title ==" -ForegroundColor Cyan
}

$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $repoRoot "infra\template.yaml") -PathType Leaf)) {
  Stop-Deploy "Run this script from a Fog Mode checkout; infra\template.yaml not found under $repoRoot"
}
if (-not (Test-Path (Join-Path $PSScriptRoot "build-lambda.ps1") -PathType Leaf)) {
  Stop-Deploy "scripts\build-lambda.ps1 not found next to deploy.ps1 under $PSScriptRoot"
}
if ($null -eq $RailradarKey) { $RailradarKey = "" }
if ($null -eq $SiteUrl) { $SiteUrl = "" }

Push-Location $repoRoot
try {
  # -------------------------------------------------------------------------
  # 1. Preflight
  # -------------------------------------------------------------------------
  Write-Section "Preflight"

  $toolHints = [ordered]@{
    "uv"   = "Install uv (https://docs.astral.sh/uv/) and make sure it is on PATH."
    "node" = "Install Node.js 20+ with npm (https://nodejs.org/) to build web-next\."
    "npm"  = "npm ships with Node.js; make sure it is on PATH."
    "aws"  = "Install AWS CLI v2 (https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) or run this script from AWS CloudShell."
    "sam"  = "Install the AWS SAM CLI (https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) or run this script from AWS CloudShell."
  }
  foreach ($tool in $toolHints.Keys) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
      Stop-Deploy ("Required tool '{0}' is not on PATH. {1} See infra\README.md." -f $tool, $toolHints[$tool])
    }
  }
  $uvVersion = ((& uv --version 2>$null) | Out-String).Trim()
  $nodeVersion = ((& node --version 2>$null) | Out-String).Trim()
  $npmVersion = ((& npm --version 2>$null) | Out-String).Trim()
  Write-Host ("tools       : {0}; node {1}; npm {2}" -f $uvVersion, $nodeVersion, $npmVersion) -ForegroundColor DarkGray

  $identityJson = & aws sts get-caller-identity --output json
  if ($LASTEXITCODE -ne 0 -or -not $identityJson) {
    Stop-Deploy "aws sts get-caller-identity failed. Configure credentials first: aws configure (or aws sso login)."
  }
  $identity = (($identityJson | Out-String) | ConvertFrom-Json)
  Write-Host ("aws identity: account {0}, arn {1}" -f $identity.Account, $identity.Arn)

  $configuredRegion = (& aws configure get region 2>$null)
  if ($LASTEXITCODE -eq 0 -and $configuredRegion) {
    Write-Host ("aws region  : profile default is {0}; deploying to {1}" -f $configuredRegion, $Region)
    if ($configuredRegion -ne $Region) {
      Write-Host ("  note: the CLI --region {0} below overrides the profile default." -f $Region) -ForegroundColor Yellow
    }
  }
  else {
    Write-Host ("aws region  : no profile default set; deploying to {0} via --region" -f $Region) -ForegroundColor Yellow
  }

  # Budget hint: read-only, best effort. Never blocks the deploy.
  try {
    $budgetsJson = & aws budgets describe-budgets --account-id $identity.Account --output json 2>$null
    if ($LASTEXITCODE -eq 0 -and $budgetsJson) {
      $parsedBudgets = (($budgetsJson | Out-String) | ConvertFrom-Json)
      $budgets = @($parsedBudgets.Budgets | Where-Object { $null -ne $_ })
      if ($budgets.Count -gt 0) {
        $names = ($budgets | ForEach-Object { "{0} (limit {1} {2})" -f $_.BudgetName, $_.BudgetLimit.Amount, $_.BudgetLimit.Unit }) -join ", "
        Write-Host ("budgets     : {0}" -f $names) -ForegroundColor DarkGray
        Write-Host "              Confirm one of these is a zero-spend alert before leaving it running." -ForegroundColor DarkGray
      }
      else {
        Write-Host "budgets     : none found. Create a zero-spend AWS Budget with an alert (Billing > Budgets)." -ForegroundColor Yellow
      }
    }
    else {
      Write-Host "budgets     : could not read (missing budgets:DescribeBudgets?). Create a zero-spend AWS Budget manually." -ForegroundColor Yellow
    }
  }
  catch {
    Write-Host "budgets     : check skipped. Create a zero-spend AWS Budget manually." -ForegroundColor Yellow
  }

  Write-Host ("deploy to   : stack '{0}', region '{1}', scheduler '{2}', web price class '{3}'" -f $StackName, $Region, $EnableScheduler, $WebPriceClass)
  Write-Host ("web mode    : {0}" -f $WebMode)
  if ([string]::IsNullOrEmpty($Email)) {
    Write-Host "alert email : none (AlertEmail empty -> no SNS email subscription)" -ForegroundColor Yellow
  }
  else {
    Write-Host ("alert email : {0} (click the SNS confirmation link after deploy)" -f $Email)
  }
  if ([string]::IsNullOrEmpty($RailradarKey)) {
    Write-Host "railradar   : no key (RAILRADAR_KEY unset -> replay/timetable adapters only)" -ForegroundColor DarkGray
  }
  else {
    Write-Host "railradar   : key provided via RAILRADAR_KEY / -RailradarKey (not printed)"
  }
  Write-Host ("origins     : {0}" -f $Origins)
  if ($Origins -eq "*") {
    Write-Host "              '*' is for the public demo; tighten to the CloudFront origin after the first deploy." -ForegroundColor Yellow
  }
  if ($SkipWeb) {
    Write-Host "web         : skipped (-SkipWeb: static export not rebuilt or uploaded)" -ForegroundColor Yellow
  }
  else {
    Write-Host ("web site url: {0}" -f $(if ([string]::IsNullOrEmpty($SiteUrl)) { if ($WebMode -eq "cloudfront") { "WebUrl output (default CloudFront domain)" } else { "WebUrl output (S3 website endpoint)" } } else { $SiteUrl }))
  }

  # -------------------------------------------------------------------------
  # 2. Quick test gate
  # -------------------------------------------------------------------------
  Write-Section "Tests"
  if ($SkipTests) {
    Write-Host "skipped (-SkipTests)" -ForegroundColor Yellow
  }
  else {
    & uv run pytest -q
    if ($LASTEXITCODE -ne 0) {
      Stop-Deploy "uv run pytest -q failed. Fix the failing tests, or re-run with -SkipTests to deploy anyway."
    }
  }

  # -------------------------------------------------------------------------
  # 3. Build the Lambda bundle (dist-lambda\)
  # -------------------------------------------------------------------------
  Write-Section "Build Lambda bundle"
  & (Join-Path $PSScriptRoot "build-lambda.ps1")
  if ($LASTEXITCODE -ne 0) {
    Stop-Deploy "scripts\build-lambda.ps1 failed (see the error above; pyproject.toml, uv.lock and app\ must exist at the repo root)."
  }
  foreach ($rel in @("dist-lambda\app\api\lambda_handler.py", "dist-lambda\app\worker\evaluate.py", "dist-lambda\app\worker\alert.py")) {
    if (-not (Test-Path (Join-Path $repoRoot $rel) -PathType Leaf)) {
      Stop-Deploy "Expected bundle file $rel was not produced."
    }
  }

  # -------------------------------------------------------------------------
  # 4. Validate and deploy. Both run from infra\ so SAM auto-discovers
  # template.yaml and samconfig.toml sitting next to each other there
  # (CodeUri ../dist-lambda also resolves relative to the template's folder).
  # -------------------------------------------------------------------------
  Push-Location (Join-Path $repoRoot "infra")
  try {
    Write-Section "Validate template"
    & sam validate --lint --region $Region
    if ($LASTEXITCODE -ne 0) {
      Write-Host "sam validate --lint failed or cfn-lint is not installed; retrying plain 'sam validate'..." -ForegroundColor Yellow
      & sam validate --region $Region
      if ($LASTEXITCODE -ne 0) {
        Stop-Deploy "sam validate failed for infra\template.yaml."
      }
    }

    Write-Section "sam deploy"
    # CLI --parameter-overrides replaces the placeholders in samconfig.toml, so
    # every parameter we care about is passed explicitly here. SAM rejects
    # empty "Key=" values, so empty AlertEmail / RailradarKey are omitted and
    # fall back to the template defaults ("").
    $parameterOverrides = @()
    if (-not [string]::IsNullOrEmpty($Email)) {
      $parameterOverrides += "AlertEmail=$Email"
    }
    $parameterOverrides += "AllowedOrigins=$Origins"
    if (-not [string]::IsNullOrEmpty($RailradarKey)) {
      $parameterOverrides += "RailradarKey=$RailradarKey"
    }
    $parameterOverrides += "EnableScheduler=$EnableScheduler"
    $parameterOverrides += "WebPriceClass=$WebPriceClass"
    $parameterOverrides += "WebMode=$WebMode"
    $deployArgs = @(
      "deploy",
      "--stack-name", $StackName,
      "--region", $Region,
      "--resolve-s3",
      "--capabilities", "CAPABILITY_IAM",
      "--no-confirm-changeset",
      "--parameter-overrides"
    ) + $parameterOverrides
    & sam @deployArgs
    if ($LASTEXITCODE -ne 0) {
      Stop-Deploy "sam deploy failed. Read the SAM error above and retry."
    }
  }
  finally {
    Pop-Location
  }

  # -------------------------------------------------------------------------
  # 5. Stack outputs
  # -------------------------------------------------------------------------
  Write-Section "Stack outputs"
  $outputsJson = & aws cloudformation describe-stacks --stack-name $StackName --region $Region --query "Stacks[0].Outputs" --output json
  if ($LASTEXITCODE -ne 0 -or -not $outputsJson) {
    Stop-Deploy "The stack deployed, but reading its outputs failed. Run: aws cloudformation describe-stacks --stack-name $StackName --region $Region"
  }
  $outputs = (($outputsJson | Out-String) | ConvertFrom-Json)
  $apiUrl = ""
  $webBucketName = ""
  $webDistributionId = ""
  $webUrl = ""
  foreach ($o in @($outputs)) {
    Write-Host ("{0,-24} {1}" -f $o.OutputKey, $o.OutputValue)
    switch ($o.OutputKey) {
      "ApiUrl" { $apiUrl = $o.OutputValue }
      "WebBucketName" { $webBucketName = $o.OutputValue }
      "WebDistributionId" { $webDistributionId = $o.OutputValue }
      "WebUrl" { $webUrl = $o.OutputValue }
    }
  }

  # -------------------------------------------------------------------------
  # 6. Static web: build Next.js export and publish to S3 + CloudFront
  # -------------------------------------------------------------------------
  if ($SkipWeb) {
    Write-Section "Web deploy skipped (-SkipWeb)"
    if ($webUrl) {
      Write-Host ("WebUrl      : {0} (still serving the previously uploaded export, if any)" -f $webUrl)
    }
  }
  else {
    $webTarget = if ($WebMode -eq "cloudfront") { "S3 + CloudFront" } else { "S3 static website" }
    Write-Section "Build + deploy web (Next.js static export -> $webTarget)"

    $webDir = Join-Path $repoRoot "web-next"
    if (-not (Test-Path (Join-Path $webDir "package.json") -PathType Leaf)) {
      Stop-Deploy "web-next\package.json was not found under $repoRoot. Create the Next.js frontend under web-next\, or re-run with -SkipWeb to deploy only the backend stack."
    }
    if (-not $apiUrl -or -not $webBucketName -or -not $webUrl -or ($WebMode -eq "cloudfront" -and -not $webDistributionId)) {
      $requiredOutputs = if ($WebMode -eq "cloudfront") { "ApiUrl / WebBucketName / WebDistributionId / WebUrl" } else { "ApiUrl / WebBucketName / WebUrl" }
      Stop-Deploy "Missing one of the stack outputs needed for the web deploy ($requiredOutputs). Check the stack outputs above, or re-run with -SkipWeb."
    }

    $effectiveSiteUrl = $webUrl
    if (-not [string]::IsNullOrEmpty($SiteUrl)) { $effectiveSiteUrl = $SiteUrl }

    # NEXT_PUBLIC_* variables are inlined by Next.js at build time.
    $env:NEXT_PUBLIC_API_BASE = $apiUrl
    $env:NEXT_PUBLIC_SITE_URL = $effectiveSiteUrl
    Write-Host ("NEXT_PUBLIC_API_BASE : {0}" -f $env:NEXT_PUBLIC_API_BASE)
    Write-Host ("NEXT_PUBLIC_SITE_URL : {0}" -f $env:NEXT_PUBLIC_SITE_URL)

    $npmInstallExit = -1
    $npmBuildExit = -1
    Push-Location $webDir
    try {
      & npm install
      $npmInstallExit = $LASTEXITCODE
      if ($npmInstallExit -eq 0) {
        & npm run build
        $npmBuildExit = $LASTEXITCODE
      }
    }
    finally {
      Pop-Location
    }
    if ($npmInstallExit -ne 0) {
      Stop-Deploy "npm install failed in web-next\ (exit code $npmInstallExit)."
    }
    if ($npmBuildExit -ne 0) {
      Stop-Deploy "npm run build failed in web-next\ (exit code $npmBuildExit). The Next.js config must use output: 'export' and emit web-next\out\."
    }

    $webOut = Join-Path $webDir "out"
    if (-not (Test-Path (Join-Path $webOut "index.html") -PathType Leaf)) {
      Stop-Deploy "web-next\out\index.html was not produced by npm run build. Check next.config (output: 'export') and the build log above."
    }

    Write-Host ("Uploading {0} -> s3://{1} (--delete)" -f $webOut, $webBucketName) -ForegroundColor DarkGray
    & aws s3 sync $webOut "s3://$webBucketName" --delete --region $Region
    if ($LASTEXITCODE -ne 0) {
      Stop-Deploy "aws s3 sync to s3://$webBucketName failed."
    }

    if ($WebMode -eq "cloudfront") {
      Write-Host ("Invalidating CloudFront distribution {0} (/*)" -f $webDistributionId) -ForegroundColor DarkGray
      & aws cloudfront create-invalidation --distribution-id $webDistributionId --paths "/*"
      if ($LASTEXITCODE -ne 0) {
        Stop-Deploy "aws cloudfront create-invalidation failed for distribution $webDistributionId."
      }
    }
    else {
      Write-Host "s3-website mode: S3 static website hosting has no CDN cache to invalidate; skipping CloudFront invalidation." -ForegroundColor DarkGray
    }
  }

  # -------------------------------------------------------------------------
  # 7. Next steps
  # -------------------------------------------------------------------------
  Write-Section "Next steps"
  if ($webUrl) {
    Write-Host ("Web app      : {0}" -f $webUrl)
  }
  if ($apiUrl) {
    Write-Host ("API health   : Invoke-RestMethod `"{0}/api/health`"" -f $apiUrl)
    Write-Host ("Demo presets : Invoke-RestMethod `"{0}/api/demo`"" -f $apiUrl)
  }
  if (-not [string]::IsNullOrEmpty($Email)) {
    Write-Host "Alerts       : open the SNS 'Confirm subscription' email sent to $Email before expecting any alert mail."
  }
  if ($webUrl) {
    $originLabel = if ($WebMode -eq "cloudfront") { "CloudFront URL" } else { "S3 website URL" }
    Write-Host ("CORS origin  : re-run with -Origins `"{0}`" once the {1} is known (currently '{2}')." -f $webUrl, $originLabel, $Origins)
  }
  Write-Host "Disable timer: .\scripts\deploy.ps1 -StackName $StackName -EnableScheduler false   (or disable the schedule in the EventBridge console)"
  if ($webBucketName) {
    Write-Host ("Delete stack : aws s3 rm `"s3://{0}`" --recursive --region {1} ; sam delete --stack-name {2} --region {1}   (empty the bucket first)" -f $webBucketName, $Region, $StackName)
  }
  else {
    Write-Host ("Delete stack : sam delete --stack-name {0} --region {1}   (empty WebBucket first if it exists)" -f $StackName, $Region)
  }
}
finally {
  Pop-Location
}
