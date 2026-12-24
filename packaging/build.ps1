# Builds dist\ez-windows-mcp-setup.exe (one file, no console window). Needs Python 3.10+ on PATH.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
python -m pip install --upgrade pip pyinstaller
python -m unittest discover -s tests
if ($LASTEXITCODE) { throw "tests failed" }
python -m PyInstaller --noconfirm --onefile --windowed --name ez-windows-mcp-setup `
  --icon src/wmcp/assets/star.ico --version-file packaging/version_info.txt --paths src `
  --add-data "src/wmcp/assets;wmcp/assets" `
  --hidden-import wmcp.core --hidden-import wmcp.wizard --hidden-import wmcp.ui --hidden-import wmcp.status `
  packaging/launch.py
if ($LASTEXITCODE) { throw "pyinstaller failed" }
Get-Item dist\ez-windows-mcp-setup.exe | Select-Object Name, Length
