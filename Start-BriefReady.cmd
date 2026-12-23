@echo off
setlocal
cd /d "%~dp0"
title BriefReady - local dashboard
set "PORT=4178"
echo BriefReady - local dashboard
echo.
echo Projects and history are saved locally for this Windows user.
echo Checking for an existing dashboard...
echo.
node release\server.mjs --open
if errorlevel 1 (
  echo BriefReady could not start. See the message above.
  pause
)



