@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Bitte zuerst Node.js installieren: https://nodejs.org & pause & exit /b 1)
node bank\server.js
pause
