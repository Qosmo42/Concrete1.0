@echo off
title JARVIS — Personal PC Assistant
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js 22 LTS from https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [SETUP] Created .env from .env.example
  echo Please fill in GEMINI_API_KEY, JARVIS_PIN, GMAIL_USER, GMAIL_APP_PASSWORD, and ALLOWED_FOLDERS in .env
  start notepad ".env"
  pause
  exit /b 0
)

if not exist "node_modules" (
  echo [SETUP] Installing dependencies...
  call npm install
)

echo [JARVIS] Building dashboard...
call npm run build

echo [JARVIS] Starting LIVE MODE server on http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"
call npm start
pause
