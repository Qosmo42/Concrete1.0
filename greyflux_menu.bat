@echo off
setlocal EnableExtensions
title GREYFLUX - AWECGM Electricity Forecasting Menu
cd /d "%~dp0"

set "SCRIPT=greyflux.py"
set "CFG=greyflux_settings.bat"

rem ---------------- defaults (overridden by the saved settings file) ----------------
set "DATA="
set "POP="
set "UNIT=auto"
set "SY=2027"
set "EY=2029"
set "NTEST="
set "MC=30"
set "ANCHOR=first"
set "POPG="
set "REFIT=0"
set "OUT=greyflux_results"
if exist "%CFG%" call "%CFG%"

call :findpython

:menu
cls
set "SHOW_DATA=%DATA%"
if not defined DATA set "SHOW_DATA=internet search (ORMECO / DOE / PSA real data)"
set "SHOW_POP=%POP%"
if not defined POP set "SHOW_POP=PSA OpenSTAT census counts fetched from the internet"
set "SHOW_NTEST=%NTEST%"
if not defined NTEST set "SHOW_NTEST=auto (36 months / 3 years)"
set "SHOW_POPG=%POPG%"
if not defined POPG set "SHOW_POPG=auto (trend of census counts)"
set "SHOW_PY=%PYTHON%"
if not defined PYTHON set "SHOW_PY=NOT FOUND - install Python 3.9+ from python.org"
set "SHOW_REFIT=off (fast)"
if "%REFIT%"=="1" set "SHOW_REFIT=on (slow)"

echo ============================================================================
echo   GREYFLUX  -  Electricity Forecasting for Oriental Mindoro  (AWECGM)
echo ============================================================================
echo   Python      : %SHOW_PY%
echo   Data file   : %SHOW_DATA%
echo   Population  : %SHOW_POP%
echo   Unit        : %UNIT%        Forecast window : %SY% - %EY%
echo   Hold-out    : %SHOW_NTEST%
echo   Monte-Carlo : %MC% draws    Anchor : %ANCHOR%    ARIMA refit : %SHOW_REFIT%
echo   Pop. growth : %SHOW_POPG%
echo   Output dir  : %OUT%
echo ============================================================================
echo   SETUP
echo     [1]  Install required packages
echo     [2]  Check installation
echo     [3]  Write blank CSV templates (optional; the default run searches the internet)
echo.
echo   RUN
echo     [4]  Run DEMO (synthetic data - only to see how the output looks)
echo     [5]  Run FULL (search the internet for real data, then forecast and write the PDF)
echo     [6]  Run QUICK (no Monte-Carlo, no plots, no PDF figures)
echo.
echo   SETTINGS
echo     [7]  Use a consumption file instead of the embedded table (optional)
echo     [8]  Use a population file instead of the embedded PSA counts (optional)
echo     [9]  Set consumption unit (auto / kWh / MWh / GWh)
echo     [10] Set forecast window (start year / end year)
echo     [11] Set hold-out length for the back-test
echo     [12] Set Monte-Carlo draws (sensitivity analysis)
echo     [13] Set grey-model anchor (first = paper formula / last)
echo     [14] Set population growth override after last census
echo     [15] Toggle ARIMA re-fit at every rolling step (slow)
echo     [16] Set output folder
echo     [17] Reset all settings to defaults
echo.
echo   RESULTS
echo     [18] Open results folder
echo     [19] Open Excel results
echo     [20] View text report
echo     [22] Open PDF report (results with descriptions)
echo.
echo   HELP
echo     [21] Input file format guide
echo     [0]  Exit
echo ============================================================================
set "choice="
set /p "choice=Enter your choice: "

if "%choice%"=="1"  goto install
if "%choice%"=="2"  goto check
if "%choice%"=="3"  goto templates
if "%choice%"=="4"  goto rundemo
if "%choice%"=="5"  goto runfull
if "%choice%"=="6"  goto runquick
if "%choice%"=="7"  goto setdata
if "%choice%"=="8"  goto setpop
if "%choice%"=="9"  goto setunit
if "%choice%"=="10" goto setyears
if "%choice%"=="11" goto setntest
if "%choice%"=="12" goto setmc
if "%choice%"=="13" goto setanchor
if "%choice%"=="14" goto setpopg
if "%choice%"=="15" goto togglerefit
if "%choice%"=="16" goto setout
if "%choice%"=="17" goto reset
if "%choice%"=="18" goto openfolder
if "%choice%"=="19" goto openexcel
if "%choice%"=="20" goto viewreport
if "%choice%"=="21" goto help
if "%choice%"=="22" goto openpdf
if "%choice%"=="0"  goto quit
echo.
echo Invalid choice. Please type a number from the menu.
pause
goto menu


rem ============================== SETUP ==============================
:install
call :needpy
if errorlevel 1 goto menu
echo.
echo Installing / updating packages. This needs an internet connection...
echo.
%PYTHON% -m pip install --upgrade pip
%PYTHON% -m pip install --upgrade numpy pandas scipy statsmodels matplotlib openpyxl reportlab pypdf
if errorlevel 1 goto install_fail
echo.
echo Installation finished. Use option 2 to verify.
pause
goto menu
:install_fail
echo.
echo Something went wrong - see the messages above.
pause
goto menu

:check
call :needpy
if errorlevel 1 goto menu
echo.
%PYTHON% --version
echo.
%PYTHON% -c "import importlib.util; mods=['numpy','pandas','scipy','statsmodels','matplotlib','openpyxl','reportlab','pypdf']; [print(('OK       ' if importlib.util.find_spec(m) else 'MISSING  ')+m) for m in mods]"
echo.
if exist "%SCRIPT%" goto check_found
echo WARNING: %SCRIPT% is not in this folder:
echo   %CD%
goto check_end
:check_found
echo Found %SCRIPT%
:check_end
echo.
echo If anything says MISSING, run option 1.
pause
goto menu

:templates
call :needpy
if errorlevel 1 goto menu
call :needscript
if errorlevel 1 goto menu
echo.
echo Writing blank input templates. The default run does not need them:
echo option 5 searches the internet for real ORMECO and PSA data.
echo.
%PYTHON% "%SCRIPT%" --make-template --out templates
echo.
echo Templates are in the folder: templates
pause
goto menu


rem ============================== RUN ==============================
:rundemo
call :needpy
if errorlevel 1 goto menu
call :needscript
if errorlevel 1 goto menu
echo.
echo Running the DEMO on SYNTHETIC data (takes about 1 minute)...
echo.
set ARGS=--demo --start-year %SY% --end-year %EY% --mc %MC% --anchor %ANCHOR% --out "%OUT%_demo"
if defined NTEST set ARGS=%ARGS% --n-test %NTEST%
if "%REFIT%"=="1" set ARGS=%ARGS% --arima-refit
%PYTHON% "%SCRIPT%" %ARGS%
echo.
echo Demo results are in the folder: %OUT%_demo
pause
goto menu

:runquick
set "QUICK=1"
goto runmine
:runfull
set "QUICK=0"
:runmine
call :needpy
if errorlevel 1 goto menu
call :needscript
if errorlevel 1 goto menu
set ARGS=--unit %UNIT% --start-year %SY% --end-year %EY% --anchor %ANCHOR% --out "%OUT%"
if not defined DATA goto skipdata
if not exist "%DATA%" goto nodata
set ARGS=%ARGS% --data "%DATA%"
:skipdata
if not defined POP goto skippop
if not exist "%POP%" echo [note] Population file "%POP%" not found - using the embedded PSA counts.
if exist "%POP%" set ARGS=%ARGS% --population "%POP%"
:skippop
if defined NTEST set ARGS=%ARGS% --n-test %NTEST%
if defined POPG set ARGS=%ARGS% --pop-growth %POPG%
if "%REFIT%"=="1" set ARGS=%ARGS% --arima-refit
if "%QUICK%"=="1" goto addquick
set ARGS=%ARGS% --mc %MC%
goto runnow
:addquick
set ARGS=%ARGS% --mc 0 --no-plots
:runnow
echo.
echo Searching the internet for real Oriental Mindoro data, then running GREYFLUX...
echo This needs an internet connection. The PDF report is written at the end.
echo.
%PYTHON% "%SCRIPT%" %ARGS%
echo.
echo Finished. Results are in the folder: %OUT%
echo (use options 22 = PDF report, 19 = Excel, 20 = text report, 18 = folder)
pause
goto menu

:nodata
echo.
echo Data file not found: %DATA%
echo Use option 7 to choose it again, or clear it with option 17.
pause
goto menu


rem ============================== SETTINGS ==============================
:setdata
call :askdata
goto menu

:askdata
echo.
echo Type or paste the full path of your ORMECO consumption file (.csv or .xlsx).
echo Tip: you can drag the file into this window. Leave empty to cancel.
set "NEWDATA="
set /p "NEWDATA=File: "
if not defined NEWDATA exit /b 0
set "NEWDATA=%NEWDATA:"=%"
if exist "%NEWDATA%" goto askdata_ok
echo File not found: %NEWDATA%
pause
exit /b 0
:askdata_ok
set "DATA=%NEWDATA%"
call :save
exit /b 0

:setpop
echo.
echo Population file (.csv or .xlsx with columns: year,population).
echo Current: %SHOW_POP%
echo Leave empty to go back to the embedded PSA census counts.
set "NEWPOP="
set /p "NEWPOP=File: "
if not defined NEWPOP set "POP="
if defined NEWPOP set "NEWPOP=%NEWPOP:"=%"
if defined NEWPOP set "POP=%NEWPOP%"
call :save
goto menu

:setunit
echo.
echo Unit of the consumption column in your file:
echo   [1] auto (detect from the column name, else MWh)
echo   [2] kWh
echo   [3] MWh
echo   [4] GWh
set "u="
set /p "u=Choose 1-4: "
if "%u%"=="1" set "UNIT=auto"
if "%u%"=="2" set "UNIT=kWh"
if "%u%"=="3" set "UNIT=MWh"
if "%u%"=="4" set "UNIT=GWh"
call :save
goto menu

:setyears
echo.
set "ny="
set /p "ny=First year of the forecast window [%SY%]: "
if defined ny call :isyear "%ny%" && set "SY=%ny%"
set "ney="
set /p "ney=Last year of the forecast window [%EY%]: "
if defined ney call :isyear "%ney%" && set "EY=%ney%"
if %EY% LSS %SY% (
    echo End year was before start year - values reset to 2027 - 2029.
    set "SY=2027"
    set "EY=2029"
    pause
)
call :save
goto menu

:isyear
echo %~1| findstr /r "^[12][0-9][0-9][0-9]$" >nul
exit /b %errorlevel%

:setntest
echo.
echo Hold-out length = how many of the LAST observations are hidden from the models
echo and used to test them. Monthly data: 36 means the last 3 years.
echo Leave empty for automatic.
set "nt="
set /p "nt=Number of periods [%NTEST%]: "
if not defined nt goto menu
echo %nt%| findstr /r "^[0-9][0-9]*$" >nul
if errorlevel 1 (
    echo Please enter a whole number.
    pause
    goto menu
)
set "NTEST=%nt%"
call :save
goto menu

:setmc
echo.
echo Monte-Carlo draws for the sensitivity analysis (0 = skip, 30 = default, 100 = slower).
set "m="
set /p "m=Draws [%MC%]: "
if not defined m goto menu
echo %m%| findstr /r "^[0-9][0-9]*$" >nul
if errorlevel 1 (
    echo Please enter a whole number.
    pause
    goto menu
)
set "MC=%m%"
call :save
goto menu

:setanchor
echo.
echo Grey-model response anchor:
echo   [1] first = E_1, exactly as in the paper formula (default)
echo   [2] last  = anchored at the latest observation
set "a="
set /p "a=Choose 1-2: "
if "%a%"=="1" set "ANCHOR=first"
if "%a%"=="2" set "ANCHOR=last"
call :save
goto menu

:setpopg
echo.
echo Annual population growth to assume AFTER the last census, as a decimal
echo (example: 0.012 = 1.2 percent per year). Leave empty for automatic.
set "pg="
set /p "pg=Growth: "
set "POPG=%pg%"
call :save
goto menu

:togglerefit
if "%REFIT%"=="1" goto refit_off
set "REFIT=1"
goto refit_done
:refit_off
set "REFIT=0"
:refit_done
call :save
goto menu

:setout
echo.
echo Output folder (relative or full path). Current: %OUT%
set "o="
set /p "o=Folder: "
if not defined o goto menu
set "o=%o:"=%"
set "OUT=%o%"
call :save
goto menu

:reset
echo.
set "yn="
set /p "yn=Reset all settings to defaults? (Y/N): "
if /i not "%yn%"=="Y" goto menu
if exist "%CFG%" del "%CFG%"
set "DATA="
set "POP="
set "UNIT=auto"
set "SY=2027"
set "EY=2029"
set "NTEST="
set "MC=30"
set "ANCHOR=first"
set "POPG="
set "REFIT=0"
set "OUT=greyflux_results"
echo Settings reset.
pause
goto menu

:save
> "%CFG%" echo set "DATA=%DATA%"
>> "%CFG%" echo set "POP=%POP%"
>> "%CFG%" echo set "UNIT=%UNIT%"
>> "%CFG%" echo set "SY=%SY%"
>> "%CFG%" echo set "EY=%EY%"
>> "%CFG%" echo set "NTEST=%NTEST%"
>> "%CFG%" echo set "MC=%MC%"
>> "%CFG%" echo set "ANCHOR=%ANCHOR%"
>> "%CFG%" echo set "POPG=%POPG%"
>> "%CFG%" echo set "REFIT=%REFIT%"
>> "%CFG%" echo set "OUT=%OUT%"
exit /b 0


rem ============================== RESULTS ==============================
:openfolder
call :pickfolder
if exist "%RES%" goto openfolder_ok
echo.
echo Results folder not found yet. Run the model first.
pause
goto menu
:openfolder_ok
start "" "%RES%"
goto menu

:openpdf
call :pickfolder
if exist "%RES%\GREYFLUX_Results_Report.pdf" goto openpdf_ok
echo.
echo GREYFLUX_Results_Report.pdf not found in:
echo   %RES%
echo Run the model first (option 5), after installing the packages (option 1).
pause
goto menu
:openpdf_ok
start "" "%RES%\GREYFLUX_Results_Report.pdf"
goto menu

:openexcel
call :pickfolder
if exist "%RES%\greyflux_results.xlsx" goto openexcel_ok
echo.
echo greyflux_results.xlsx not found in:
echo   %RES%
echo Run the model first.
pause
goto menu
:openexcel_ok
start "" "%RES%\greyflux_results.xlsx"
goto menu

:viewreport
call :pickfolder
if exist "%RES%\report.txt" goto viewreport_ok
echo.
echo report.txt not found in:
echo   %RES%
echo Run the model first.
pause
goto menu
:viewreport_ok
start "" notepad "%RES%\report.txt"
goto menu

:pickfolder
rem uses the real-data folder if it exists, otherwise the demo folder
set "RES=%OUT%"
if not exist "%RES%\report.txt" if exist "%OUT%_demo\report.txt" set "RES=%OUT%_demo"
exit /b 0


rem ============================== HELP ==============================
:help
cls
echo ============================================================================
echo   WHERE THE DATA GOES
echo ============================================================================
echo.
echo   The default run searches the internet for real data. No sample table is used.
echo.
echo   1) Consumption: ORMECO annual offtake and, if 60+ months can be read,
echo      ORMECO generation-charge totals from ormeco-inc.com.
echo   2) Population: PSA OpenSTAT census counts for Oriental Mindoro.
echo   3) Cross-checks: DOE, PSA, and the ORMECO annual report.
echo.
echo   If the search cannot return a real series, the run stops. It does not
echo   switch to synthetic data. Option 4 is the optional synthetic demo only.
echo.
echo   Optional: options 7 and 8 let you use a .csv/.xlsx file instead.
echo   Option 3 writes blank templates if you later have a private extract.
echo.
echo   Typical workflow:  1 install -^> 5 search and run -^> 22 open the PDF report
echo.
echo   Output folder: GREYFLUX_Results_Report.pdf, greyflux_results.xlsx,
echo   report.txt and fig1..fig7 PNG.
echo ============================================================================
pause
goto menu


rem ============================== HELPERS ==============================
:findpython
set "PYTHON="
py -3 --version >nul 2>&1 && set "PYTHON=py -3"
if defined PYTHON exit /b 0
python --version >nul 2>&1 && set "PYTHON=python"
exit /b 0

:needpy
if defined PYTHON exit /b 0
call :findpython
if defined PYTHON exit /b 0
echo.
echo Python was not found on this computer.
echo Install Python 3.9 or newer from https://www.python.org/downloads/
echo and tick "Add python.exe to PATH" in the installer, then run this menu again.
pause
exit /b 1

:needscript
if exist "%SCRIPT%" exit /b 0
echo.
echo %SCRIPT% was not found in this folder:
echo   %CD%
echo Put greyflux.py and this .bat file in the same folder.
pause
exit /b 1

:quit
endlocal
exit /b 0
