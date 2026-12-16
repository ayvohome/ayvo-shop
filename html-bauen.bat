@echo off
rem AYVO Shop als EINE HTML-Datei bauen (Windows: Doppelklick)
cd /d "%~dp0"
node scripts\build-html.js
if exist ayvo-shop.html start "" ayvo-shop.html
pause
