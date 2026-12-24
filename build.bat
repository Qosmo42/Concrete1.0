@echo off
cd /d "%~dp0"
echo Building ZMAX Pets Engine (Windows)...
if exist classes rmdir /s /q classes
mkdir classes
if exist ZMAX.jar del /q ZMAX.jar

powershell -Command "javac -encoding UTF-8 -cp 'lib/*' -d classes (Get-ChildItem -Recurse -Filter *.java src, src_generic, src_win | Select-Object -ExpandProperty FullName)"
if %ERRORLEVEL% NEQ 0 (
    echo Compilation failed.
    pause
    exit /b %ERRORLEVEL%
)

jar cfm ZMAX.jar MANIFEST.MF -C classes .
if %ERRORLEVEL% NEQ 0 (
    echo Jar creation failed.
    pause
    exit /b %ERRORLEVEL%
)

echo Build successful! Created ZMAX.jar
