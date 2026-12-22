param(
    [string]$ExePath = "$PSScriptRoot\QuotaPulse.exe",
    [switch]$TrustOnThisPC
)

$ErrorActionPreference = "Stop"
$Subject = "CN=QuotaPulse Local Developer"

if (-not (Test-Path $ExePath)) {
    Write-Error "Executable not found at: $ExePath"
    exit 1
}

# 1. Locate or generate a personal Code Signing certificate in CurrentUser\My (no Administrator rights required)
$cert = Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert |
    Where-Object { $_.Subject -eq $Subject -and $_.NotAfter -gt (Get-Date) } |
    Select-Object -First 1

if (-not $cert) {
    Write-Host "[1/3] Creating personal Code Signing certificate ($Subject)..." -ForegroundColor Cyan
    $cert = New-SelfSignedCertificate `
        -Type CodeSigningCert `
        -Subject $Subject `
        -KeyAlgorithm RSA `
        -KeyLength 2048 `
        -HashAlgorithm SHA256 `
        -CertStoreLocation "Cert:\CurrentUser\My" `
        -NotAfter (Get-Date).AddYears(5)
} else {
    Write-Host "[1/3] Reusing existing Code Signing certificate: $($cert.Thumbprint)" -ForegroundColor Cyan
}

# 2. Optionally register the certificate in CurrentUser\Root & TrustedPublisher
# Windows will display its official confirmation prompt so you explicitly approve trusting your local certificate.
if ($TrustOnThisPC) {
    Write-Host "[2/3] Importing certificate into CurrentUser\Root & TrustedPublisher (approve the Windows confirmation dialog if prompted)..." -ForegroundColor Yellow
    $tempCer = Join-Path $env:TEMP "QuotaPulse_LocalDev.cer"
    Export-Certificate -Cert $cert -FilePath $tempCer -Force | Out-Null
    Import-Certificate -FilePath $tempCer -CertStoreLocation "Cert:\CurrentUser\Root" | Out-Null
    Import-Certificate -FilePath $tempCer -CertStoreLocation "Cert:\CurrentUser\TrustedPublisher" | Out-Null
    Remove-Item $tempCer -Force -ErrorAction SilentlyContinue
} else {
    Write-Host "[2/3] Skipping Root store import (pass -TrustOnThisPC to mark this signature Valid on your local Windows user profile)." -ForegroundColor DarkGray
}

# 3. Apply SHA-256 Authenticode signature
Write-Host "[3/3] Applying SHA-256 Authenticode signature to $ExePath ..." -ForegroundColor Cyan
$sig = Set-AuthenticodeSignature -FilePath $ExePath -Certificate $cert -HashAlgorithm SHA256 -TimestampServer "http://timestamp.digicert.com"
if ($sig.Status -eq "UnknownError") {
    $sig = Set-AuthenticodeSignature -FilePath $ExePath -Certificate $cert -HashAlgorithm SHA256
}

Write-Host "`nDone! Signature status:" -ForegroundColor Green
Get-AuthenticodeSignature -FilePath $ExePath | Format-List Status, StatusMessage, SignerCertificate
