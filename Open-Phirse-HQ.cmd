@echo off
setlocal
cd /d "%~dp0"
node backend/scripts/open-hq.js
if errorlevel 1 pause
