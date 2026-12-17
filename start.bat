@echo off
chcp 65001 >nul
title AYVO Shop
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js fehlt. Bitte installieren: https://nodejs.org  ^(Version "LTS"^)
  echo   Danach diese Datei nochmal doppelklicken.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  if not exist "data\db.json" (
    echo.
    echo   Erster Start: Lege das Start-Passwort fuer das Team-Panel fest.
    echo   ^(Es wird sofort verschluesselt gespeichert und muss beim ersten Login geaendert werden.^)
    echo.
    set /p AYVO_PW=  Start-Passwort:
    call :setpw
  )
)

echo.
echo   Shop wird gestartet ... Browser oeffnet sich gleich.
start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:3000"
node server.js
pause
exit /b 0

:setpw
powershell -NoProfile -Command "$p=$env:AYVO_PW; (Get-Content .env) -replace '^INITIAL_TEAM_PASSWORD=.*', ('INITIAL_TEAM_PASSWORD=' + $p) | Set-Content -Encoding UTF8 .env"
exit /b 0
