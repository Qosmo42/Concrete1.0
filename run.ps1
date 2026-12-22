# One command (PowerShell):  .\run.ps1   (any run.py flags pass straight through)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Test-Path ".venv\Scripts\python.exe")) { python -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install -q --disable-pip-version-check -r requirements.txt
& .\.venv\Scripts\python.exe run.py @args
