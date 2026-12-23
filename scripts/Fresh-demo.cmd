@echo off
setlocal
cd /d "%~dp0.."
set "DG_ROOT=%CD%\.data\demo-%RANDOM%-%RANDOM%"
echo Using %DG_ROOT%
call Start.cmd
