@echo off
setlocal
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  py -3 -m venv .venv
  if errorlevel 1 goto :error
)
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
if errorlevel 1 goto :error
python -m pip install -r requirements.txt
if errorlevel 1 goto :error
python -m pytest -q
if errorlevel 1 goto :error
python -m compileall -q src run_parkflow.py
if errorlevel 1 goto :error
python -m PyInstaller --noconfirm --clean pyinstaller.spec
if errorlevel 1 goto :error
echo.
echo Build concluido. Verifique dist\ParkFlow.exe no Windows antes de distribuir.
echo Teste primeira abertura, reabertura com dados persistidos, icone e ausencia de console.
exit /b 0
:error
echo O build falhou. Leia as mensagens acima e corrija o ambiente ou o erro antes de distribuir.
exit /b 1
