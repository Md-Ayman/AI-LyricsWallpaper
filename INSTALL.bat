@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Install Node.js LTS from https://nodejs.org then run this file again. & pause & exit /b 1)
call npm install || (echo Install failed. & pause & exit /b 1)
call npm run dist || (echo Build failed. & pause & exit /b 1)
for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"`) do set "DESK=%%D"
copy /y "dist\LyricWallpaper-Portable.exe" "%DESK%\Lyric Wallpaper.exe" >nul && echo Installed: "%DESK%\Lyric Wallpaper.exe"
start "" "%DESK%\Lyric Wallpaper.exe"
pause
