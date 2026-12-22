@echo off
cd /d "%~dp0"
where pythonw >nul 2>nul && (start "" pythonw renpy_translator.py) || (python renpy_translator.py & pause)
