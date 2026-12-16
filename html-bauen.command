#!/bin/bash
# AYVO Shop als EINE HTML-Datei bauen (Mac: Doppelklick)
cd "$(dirname "$0")"
node scripts/build-html.js && open ayvo-shop.html
read -r -p "Enter zum Schliessen"
