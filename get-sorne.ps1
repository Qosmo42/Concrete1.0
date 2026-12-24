# One-line Windows installer (PowerShell):
#   irm https://raw.githubusercontent.com/mykytasch/Sorne/main/get-sorne.ps1 | iex
# Downloads the latest release from PowerShell (no browser download, so SmartScreen's "downloaded file" warning does not apply) and installs Sorne for the current user.
& {
  $ErrorActionPreference = "Stop"
  $repo = "mykytasch/Sorne"
  Write-Host "Looking up the latest Sorne release..."
  $rel = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{ "User-Agent" = "sorne-installer" }
  $asset = $rel.assets | Where-Object { $_.name -eq "Sorne-Setup-x64.exe" } | Select-Object -First 1
  if (-not $asset) { throw "No Windows installer found in the latest release." }
  $out = Join-Path $env:TEMP "Sorne-Setup-x64.exe"
  Write-Host "Downloading $($asset.browser_download_url)"
  Invoke-WebRequest $asset.browser_download_url -OutFile $out
  Write-Host "Installing (no administrator rights needed)..."
  $p = Start-Process -FilePath $out -ArgumentList "/SILENT", "/TASKS=desktopicon" -Wait -PassThru
  Remove-Item $out -Force -ErrorAction SilentlyContinue
  if ($p.ExitCode -ne 0) { throw "Installer exited with code $($p.ExitCode)." }
  Write-Host "Done. Launch 'Sorne' from the Desktop or Start Menu."
}
