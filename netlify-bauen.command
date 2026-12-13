#!/bin/bash
# AYVO Test-Version fuer Netlify bauen (Mac: Doppelklick)
cd "$(dirname "$0")"
node scripts/build-netlify.js && (open . ; open https://app.netlify.com/drop) >/dev/null 2>&1
read -r -p "Enter zum Schliessen"
