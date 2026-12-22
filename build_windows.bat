@echo off
setlocal

set "SETTINGS_BACKUP=dist\QuoteFloat-settings.backup.json"
if exist "%SETTINGS_BACKUP%" (
    echo A previous settings backup exists at "%SETTINGS_BACKUP%".
    echo Restore or rename it before building again.
    exit /b 1
)

if not exist "dist\QuoteFloat\settings.json" goto build
copy /Y "dist\QuoteFloat\settings.json" "%SETTINGS_BACKUP%" >nul
if errorlevel 1 exit /b 1

:build
python -m PyInstaller --noconfirm --clean --windowed --onedir --name QuoteFloat --add-data "assets;assets" main.py
set "BUILD_EXIT_CODE=%ERRORLEVEL%"
if not "%BUILD_EXIT_CODE%"=="0" goto build_failed

if exist "%SETTINGS_BACKUP%" goto restore_settings
copy "settings.json" "dist\QuoteFloat\settings.json" >nul
if errorlevel 1 exit /b 1
goto build_succeeded

:restore_settings
copy /Y "%SETTINGS_BACKUP%" "dist\QuoteFloat\settings.json" >nul
if errorlevel 1 goto restore_failed
del "%SETTINGS_BACKUP%" >nul
goto build_succeeded

:build_failed
if not exist "%SETTINGS_BACKUP%" goto report_build_failure
if not exist "dist\QuoteFloat" mkdir "dist\QuoteFloat"
copy /Y "%SETTINGS_BACKUP%" "dist\QuoteFloat\settings.json" >nul
if errorlevel 1 goto restore_failed
del "%SETTINGS_BACKUP%" >nul

:report_build_failure
echo PyInstaller build failed.
exit /b %BUILD_EXIT_CODE%

:restore_failed
echo Could not restore settings. The backup remains at "%SETTINGS_BACKUP%".
exit /b 1

:build_succeeded
echo Build complete: dist\QuoteFloat\QuoteFloat.exe
