# Verifies the Authenticode signature of a signed Deciplain installer before it may be published as signed.
# Checks: Windows reports the signature as Valid (chain to a trusted root), the signer is the expected publisher,
# the signature is timestamped (so it stays valid after the certificate expires), signtool's own policy check passes,
# and the file metadata names the product and version. Writes a JSON report; exit code 0 only when all checks pass.
#
#   pwsh packaging/windows/verify_signature.ps1 -File signed\Deciplain-...-setup.exe -Version 0.1.0-rc.4 `
#        -NumVersion 0.1.0.2 [-Publisher "SignPath Foundation"] [-Report signature_report.json]
param(
  [Parameter(Mandatory = $true)][string]$File,
  [Parameter(Mandatory = $true)][string]$Version,
  [Parameter(Mandatory = $true)][string]$NumVersion,
  [string]$Publisher = "SignPath Foundation",
  [string]$Report = "signature_report.json"
)
$ErrorActionPreference = "Stop"
$failures = @()
$sig = Get-AuthenticodeSignature -FilePath $File
if ($sig.Status -ne "Valid") { $failures += "signature status is $($sig.Status): $($sig.StatusMessage)" }
$subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { "" }
if ($subject -notmatch [regex]::Escape("CN=$Publisher")) { $failures += "signer is '$subject', expected CN=$Publisher" }
if (-not $sig.TimeStamperCertificate) { $failures += "the signature has no timestamp" }

# signtool's default Authenticode policy (/pa), with the timestamp required (/tw).
$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName -Descending | Select-Object -First 1
if ($signtool) {
  & $signtool.FullName verify /pa /tw /v $File | Out-File signtool_verify.txt
  if ($LASTEXITCODE -ne 0) { $failures += "signtool verify /pa /tw failed (see signtool_verify.txt)" }
} else { $failures += "signtool.exe not found on this machine" }

$info = (Get-Item $File).VersionInfo
if ($info.ProductName -ne "Deciplain") { $failures += "ProductName is '$($info.ProductName)'" }
if ($info.ProductVersion -notin @($Version, $NumVersion)) { $failures += "ProductVersion is '$($info.ProductVersion)'" }

$result = [ordered]@{
  file = (Split-Path $File -Leaf); sha256 = (Get-FileHash $File -Algorithm SHA256).Hash.ToLower()
  status = "$($sig.Status)"; signer = $subject
  signer_thumbprint = if ($sig.SignerCertificate) { $sig.SignerCertificate.Thumbprint } else { "" }
  signer_not_after = if ($sig.SignerCertificate) { $sig.SignerCertificate.NotAfter.ToString("o") } else { "" }
  timestamped_by = if ($sig.TimeStamperCertificate) { $sig.TimeStamperCertificate.Subject } else { "" }
  product = $info.ProductName; product_version = $info.ProductVersion
  passed = ($failures.Count -eq 0); failures = $failures
}
$result | ConvertTo-Json | Out-File $Report -Encoding utf8
$result | ConvertTo-Json
if ($failures.Count -ne 0) { throw "signature verification failed: $($failures -join '; ')" }
"Signature verified: $subject, timestamped by $($sig.TimeStamperCertificate.Subject)."
