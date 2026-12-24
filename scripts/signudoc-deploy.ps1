<#
  SignuDoc: deploys the three Edge Functions and (optionally) sets the email secrets.
  Run from anywhere:  powershell -ExecutionPolicy Bypass -File scripts\signudoc-deploy.ps1
  Needs: Node.js (for npx). No Docker needed. Nothing secret is stored in this script.
#>
param(
  [string]$ProjectRef = 'aedzbijwbwklbbuwpzni',
  [switch]$SkipSecrets
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Test-Path 'supabase/functions/signudoc-admin/index.ts')) { throw 'Run this from the CRM project (supabase/functions/signudoc-admin not found).' }
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { throw 'Node.js is required. Install it from https://nodejs.org and run again.' }

function Sb {
  & npx --yes supabase@latest @args
  if ($LASTEXITCODE -ne 0) { throw "Supabase CLI failed: supabase $($args -join ' ')" }
}

Write-Host "`n[1/3] Signing in to Supabase (a browser window opens; paste the code it shows)..." -ForegroundColor Cyan
if (-not $env:SUPABASE_ACCESS_TOKEN) { Sb login }

Write-Host "`n[2/3] Deploying SignuDoc functions to project $ProjectRef ..." -ForegroundColor Cyan
foreach ($fn in 'signudoc-admin', 'signudoc-sign', 'signudoc-verify') {
  Write-Host "  -> $fn"
  Sb functions deploy $fn --project-ref $ProjectRef --use-api
}

if ($SkipSecrets) { Write-Host "`nSkipping secrets (-SkipSecrets)."; }
else {
  Write-Host "`n[3/3] Email secrets (used for invitations, OTP codes and the signed copy)" -ForegroundColor Cyan
  $answer = Read-Host 'Set / update the SMTP secrets now? (Y/n)'
  if ($answer -notmatch '^(n|no)$') {
    $h = Read-Host 'SMTP host [mail.waruwenjo.com]';  if (-not $h) { $h = 'mail.waruwenjo.com' }
    $p = Read-Host 'SMTP port [465]';                 if (-not $p) { $p = '465' }
    $u = Read-Host 'SMTP user [contact@waruwenjo.com]'; if (-not $u) { $u = 'contact@waruwenjo.com' }
    $s = Read-Host 'Site URL [https://admin.waruwenjo.com]'; if (-not $s) { $s = 'https://admin.waruwenjo.com' }
    $secure = Read-Host 'SMTP password (hidden)' -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    if (-not $plain) { throw 'The SMTP password cannot be empty.' }
    $esc = { param($v) '"' + ($v -replace '\\', '\\' -replace '"', '\"') + '"' }
    $tmp = Join-Path $env:TEMP ("signudoc-secrets-" + [guid]::NewGuid().ToString('N') + '.env')
    try {
      @("SMTP_HOST=$(& $esc $h)", "SMTP_PORT=$(& $esc $p)", "SMTP_USER=$(& $esc $u)", "SMTP_PASS=$(& $esc $plain)", "SIGNUDOC_SITE_URL=$(& $esc $s)") | Set-Content -Path $tmp -Encoding ASCII
      Sb secrets set --env-file $tmp --project-ref $ProjectRef
    } finally {
      if (Test-Path $tmp) { Remove-Item $tmp -Force }
      $plain = $null
    }
  }
}
Write-Host "`nDone. In the CRM open SignuDoc and press 'Check again'." -ForegroundColor Green
