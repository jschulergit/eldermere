@echo off
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js from https://nodejs.org to run this local viewer.
  pause
  exit /b
)
start "Eldermere Local Server" /min node.exe server.mjs 4196
timeout /t 1 /nobreak >nul
start "" http://127.0.0.1:4196/
