# Lyric Wallpaper
Live synced Spotify lyrics as your Windows wallpaper. No Spotify login. Lyrics: LRCLIB. Covers: iTunes Search.

## Install (one step)
- **Local:** install Node.js LTS, double-click `INSTALL.bat` → builds and puts `Lyric Wallpaper.exe` on your Desktop.
- **Command prompt (after you publish a GitHub release, tag `v1.1.0`):**
  `powershell -c "iwr https://github.com/USER/REPO/releases/latest/download/LyricWallpaper-Portable.exe -OutFile ([Environment]::GetFolderPath('Desktop')+'\Lyric Wallpaper.exe')"`

## Use
Open the app → settings window (themes, wallpaper upload, fonts, track info). Closing it keeps the wallpaper running in the tray.
Hotkeys: Ctrl+Alt+T next theme, Ctrl+Alt+Left/Right timing.

## Add a theme
Add `{bg(c), draw(S)}` to `themes` in `renderer/app.js`, its id to `THEMES` in `main.js`, a card to `TH` in `ui/ui.js`.
MIT. Not affiliated with Spotify 
