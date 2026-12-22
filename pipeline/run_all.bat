@echo off
rem Runs the whole 10-year pipeline (resumable). Extra arguments are passed to run_all.py (e.g. --only filled, --list).
python run_all.py --install %*
echo.
pause
