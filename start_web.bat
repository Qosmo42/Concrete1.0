@echo off
call .venv\Scripts\activate.bat
echo Starting Nexus Web Dashboard at http://127.0.0.1:8765 ...
start http://127.0.0.1:8765
python -m assistant.web.server
pause
