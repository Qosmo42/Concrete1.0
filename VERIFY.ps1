$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Check { if ($LASTEXITCODE -ne 0) { throw "Command failed: $LASTEXITCODE" } }
& .\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt; Check
& .\.venv\Scripts\python.exe -m pip check; Check
& .\.venv\Scripts\python.exe -m ruff check backend/ --fix; Check
& .\.venv\Scripts\python.exe -m ruff format backend/; Check
& .\.venv\Scripts\python.exe -m ruff check backend/; Check
& .\.venv\Scripts\python.exe -m pytest backend/tests -v --cov=backend.app --cov-report=term-missing; Check
Push-Location frontend
try { npm.cmd install; Check; npm.cmd run build; Check; npm.cmd audit; Check } finally { Pop-Location }
