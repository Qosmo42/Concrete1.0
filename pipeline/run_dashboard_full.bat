@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title Iran Fire Dashboard

where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found in PATH. Install Python 3.10+ and tick "Add python.exe to PATH".
  pause & exit /b 1
)

if not exist "data\classified_10y" (
  echo.
  echo [!] Folder data\classified_10y was not found next to this file.
  echo     Put this ZIP's files INSIDE your project folder, e.g. E:\maven_escape\fire  ^(the folder that contains "data"^).
  echo.
  pause & exit /b 1
)

python -c "import streamlit, plotly, pandas, numpy, scipy, sklearn" >nul 2>nul
if errorlevel 1 (
  echo Installing required packages ^(first run only^)...
  python -m pip install --upgrade streamlit plotly pandas numpy scipy scikit-learn statsmodels pyarrow
  if errorlevel 1 ( echo Package installation failed. & pause & exit /b 1 )
)

echo.
echo Starting the dashboard... a browser tab opens at http://localhost:8501
echo First start: press the "Build dashboard data" button ^(1-3 minutes^). Close this window to stop.
echo.
python -m streamlit run fire_dashboard_full.py --server.port 8501 --browser.gatherUsageStats false
pause
