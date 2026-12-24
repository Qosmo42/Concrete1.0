@echo off
setlocal enabledelayedexpansion
REM Usage: render_and_build.bat <diagram_spec.json> <figs_dir> <draft_md> <out_dir> <case_name>

set "SCRIPT_DIR=%~dp0"
set "SPEC_JSON=%~1"
set "FIGS_DIR=%~2"
set "DRAFT_MD=%~3"
set "OUT_DIR=%~4"
set "CASE_NAME=%~5"

if "%SPEC_JSON%"=="" (
  echo Usage: render_and_build.bat ^<diagram_spec.json^> ^<figs_dir^> ^<draft_md^> ^<out_dir^> ^<case_name^>
  exit /b 1
)

if exist "%SPEC_JSON%" (
  echo [1/2] Rendering patent diagrams...
  python "%SCRIPT_DIR%diagram_renderer.py" --spec "%SPEC_JSON%" --out-dir "%FIGS_DIR%"
  if errorlevel 1 (
    echo Diagram rendering failed!
    exit /b 1
  )
) else (
  echo [1/2] No diagram_spec.json found at "%SPEC_JSON%", skipping diagram render.
)

echo [2/2] Building timestamped .md and .docx disclosure...
python "%SCRIPT_DIR%build_disclosure_docx.py" --md "%DRAFT_MD%" --out-dir "%OUT_DIR%" --case-name "%CASE_NAME%"
if errorlevel 1 (
  echo Docx build failed!
  exit /b 1
)

echo Done.
exit /b 0
