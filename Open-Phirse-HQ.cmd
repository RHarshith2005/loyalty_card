@echo off
setlocal
cd /d "%~dp0"
node --env-file-if-exists=backend/.env.clerk.local --env-file-if-exists=backend/.env.firebase.local backend/scripts/open-hq.js
if errorlevel 1 pause
