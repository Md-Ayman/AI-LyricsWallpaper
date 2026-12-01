# Lyric Wallpaper

Live, synced lyrics as your Windows desktop wallpaper. It follows whatever Spotify is playing.
No Spotify login or API key: it reads the Windows media session. Lyrics come from [LRCLIB](https://lrclib.net).

## Features
- **Wallpaper mode** (behind desktop icons) or **Overlay mode** (click-through, over windows)
- 4 themes: **Constellation** (space background), **Minimal**, **Kinetic**, **Code**
- Fonts, text size, timing nudge, start with Windows, local lyrics cache

## Get the .exe
**A. On your PC:** install [Node.js LTS](https://nodejs.org), then double-click `BUILD.bat`.
**B. On GitHub:** push this folder to a repository (branch `main`), open **Actions → Build Windows exe**, and download the `LyricWallpaper-exe` artifact.

Either way you get `LyricWallpaper-Setup-1.0.0.exe` (installer) and `LyricWallpaper-Portable-1.0.0.exe` (no install).
The exe is unsigned, so SmartScreen may warn: **More info → Run anyway**.

To run without building: `npm install` then `npm start`.

## Use
1. Run the exe. A star icon appears in the system tray (check the `^` hidden icons).
2. Play a song in the Spotify desktop app.
3. Right-click the star to change theme, mode, font, size or timing.
4. Tick **Start with Windows** to keep it on after reboot (use the installed version).

It appears on your primary monitor. It does not show up in Windows Personalization settings; the tray app is what runs the wallpaper.

| Shortcut | Action |
|---|---|
| Ctrl+Alt+T | Next theme |
| Ctrl+Alt+Left / Right | Lyrics earlier / later (current song) |

## Troubleshooting
- **"Play something on Spotify":** use the desktop app and press play. If Spotify has no media session, another player's current session is used.
- **"No synced lyrics":** LRCLIB has no timed lyrics for that track.
- **Wallpaper not visible:** switch to Overlay mode, then back. Restart the app if Explorer restarted.
- **Ctrl+Alt+arrows rotate the screen:** turn off that graphics-driver hotkey, or use the tray menu.

Word timing is estimated from line-level timestamps, so single words can be slightly early or late.

## Files
```
main.js              app, tray, desktop attach, lyrics fetch
preload.js           safe bridge to the renderer
media.ps1            reads the current song and position
renderer/index.html  wallpaper page
renderer/app.js      themes and animation
package.json         dependencies and exe settings
BUILD.bat            one-click exe build
.github/workflows/build.yml   cloud exe build
```

## Add a theme
Add an entry with `bg()` and `draw()` to `themes` in `renderer/app.js`, then add its name to `THEMES` in `main.js`.

MIT licence. Independent project, not affiliated with Spotify or Verci. Lyrics belong to their owners.
