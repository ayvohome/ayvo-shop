@echo off
chcp 65001 >nul
title AYVO - Test-Version fuer Netlify
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo   Node.js fehlt. Bitte installieren: https://nodejs.org
  pause
  exit /b 1
)
node scripts\build-netlify.js
echo   Jetzt den Ordner "netlify-demo" auf https://app.netlify.com/drop ziehen.
start "" explorer "%~dp0"
start "" https://app.netlify.com/drop
pause
