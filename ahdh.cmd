@echo off
py -3.12 -X utf8 "%~dp0launch_ahdh.py" %*
exit /b %errorlevel%
