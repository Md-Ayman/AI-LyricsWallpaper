@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Install Node.js LTS from https://nodejs.org then run this file again. & pause & exit /b 1)
call npm install || (echo Install failed. & pause & exit /b 1)
call npm run dist || (echo Build failed. & pause & exit /b 1)
echo Done. Your .exe files are in the dist folder.
explorer dist
pause
