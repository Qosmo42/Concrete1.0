@echo off
cd /d "%~dp0"
python -m PyInstaller --noconfirm --clean --onefile --windowed --name VODKA-Mod-Updater --add-data "miami.png;." --add-data "baseline.json;." updater.py
