@echo off
setlocal
cd /d "%~dp0.."
if not exist ".venv\Scripts\python.exe" exit /b 1
set "PATH=%CD%\.venv\Scripts;%PATH%"
set PYTHONUTF8=1
set AWS_EC2_METADATA_DISABLED=true
set DG_LOCAL=1
if not defined DG_EVIDENCE set "DG_EVIDENCE=build\browser"
python -m pip check || exit /b 1
python -m pytest -q backend/tests || exit /b 1
cfn-lint infra/template.yaml infra/bootstrap.yaml || exit /b 1
echo PASS CloudFormation lint for both templates
call npm.cmd --prefix frontend run build || exit /b 1
python scripts/package_lambdas.py --test || exit /b 1
python -I scripts/zip_journey.py || exit /b 1
python scripts/browser.py || exit /b 1
echo PASS local regression
exit /b 0
