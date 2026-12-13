#!/bin/bash
# AYVO Shop starten (Mac: Doppelklick, Linux: ./start.command)
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js fehlt. Bitte installieren: https://nodejs.org (Version LTS)"
  read -r -p "Enter zum Schliessen"; exit 1
fi
if [ ! -f .env ]; then
  cp .env.example .env
  if [ ! -f data/db.json ]; then
    echo; echo "Erster Start: Lege das Start-Passwort fuer das Team-Panel fest."
    read -r -s -p "Start-Passwort: " PW; echo
    AYVO_PW="$PW" node -e "const f=require('fs');f.writeFileSync('.env',f.readFileSync('.env','utf8').replace(/^INITIAL_TEAM_PASSWORD=.*$/m,'INITIAL_TEAM_PASSWORD='+process.env.AYVO_PW))"
  fi
fi
( sleep 2; (open http://localhost:3000 || xdg-open http://localhost:3000) >/dev/null 2>&1 ) &
node server.js
