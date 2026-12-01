const { app, BrowserWindow, Tray, Menu, screen, globalShortcut, nativeImage, Notification, ipcMain } = require('electron');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { spawn } = require('child_process');

if (!app.requestSingleInstanceLock()) app.quit();

const THEMES = [['constellation', 'Constellation'], ['minimal', 'Minimal'], ['kinetic', 'Kinetic'], ['code', 'Code']];
const FONTS = ['Segoe UI', 'Segoe UI Light', 'Bahnschrift', 'Georgia'];
let cfg = { theme: 'constellation', mode: 'wallpaper', scale: 1, font: 'Segoe UI', offset: 0, hidden: false };
let win, tray, ps, quitting = false, curKey = '';
let lastTrack = { status: 'idle', lines: [] }, lastPos = null;

/* ---------- settings ---------- */
const SF = () => path.join(app.getPath('userData'), 'settings.json');
const load = () => { try { Object.assign(cfg, JSON.parse(fs.readFileSync(SF(), 'utf8'))); } catch {} cfg.offset = 0; cfg.hidden = false; };
const save = () => { const { offset, hidden, ...r } = cfg; try { fs.writeFileSync(SF(), JSON.stringify(r)); } catch {} };
const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };
const note = (body) => { try { new Notification({ title: 'Lyric Wallpaper', body }).show(); } catch {} };

/* ---------- window ---------- */
let native;                                    // koffi types may only be declared once per process
function loadNative() {
  if (native) return native;
  const koffi = require('koffi');
  const u = koffi.load('user32.dll');
  const Proto = koffi.proto('bool EnumProc(void *h, intptr l)');
  return (native = {
    koffi, Proto,
    Find: u.func('void *FindWindowW(str16 c, str16 n)'),
    FindEx: u.func('void *FindWindowExW(void *p, void *a, str16 c, str16 n)'),
    Send: u.func('intptr SendMessageTimeoutW(void *h, uint32 m, uintptr w, intptr l, uint32 f, uint32 t, _Out_ uintptr *r)'),
    SetParent: u.func('void *SetParent(intptr c, void *p)'),
    PosNum: u.func('bool SetWindowPos(intptr h, intptr a, int x, int y, int cx, int cy, uint32 f)'),
    PosPtr: u.func('bool SetWindowPos(intptr h, void *a, int x, int y, int cx, int cy, uint32 f)'),
    Metric: u.func('int GetSystemMetrics(int i)'),
    Enum: u.func('bool EnumWindows(EnumProc *cb, intptr l)')
  });
}

function attachToDesktop(w, d) {
  const n = loadNative();
  const hwnd = Number(w.getNativeWindowHandle().readBigUInt64LE());
  const progman = n.Find('Progman', null);
  n.Send(progman, 0x052C, 0, 0, 0, 1000, [0]);   // ask Explorer to create the WorkerW layer

  // Physical pixels, relative to the desktop parent, which starts at the virtual screen's top-left.
  const r = screen.dipToScreenRect(null, d.bounds);
  const x = r.x - n.Metric(76), y = r.y - n.Metric(77);

  const defView = n.FindEx(progman, null, 'SHELLDLL_DefView', null);
  if (defView && n.FindEx(progman, null, 'WorkerW', null)) {   // Windows 11 24H2+: icons live inside Progman
    n.SetParent(hwnd, progman);
    n.PosPtr(hwnd, defView, x, y, r.width, r.height, 0x10);
    return;
  }
  let worker = null;                             // Windows 10 / older 11
  const cb = n.koffi.register((h) => {
    if (n.FindEx(h, null, 'SHELLDLL_DefView', null)) worker = n.FindEx(null, h, 'WorkerW', null);
    return true;
  }, n.koffi.pointer(n.Proto));
  n.Enum(cb, 0);
  n.koffi.unregister(cb);
  if (!worker) throw new Error('desktop layer not found. Use Overlay mode from the tray.');
  n.SetParent(hwnd, worker);
  n.PosNum(hwnd, 0, x, y, r.width, r.height, 0x10 | 0x4);
}

function makeWin() {
  if (win && !win.isDestroyed()) win.destroy();
  const d = screen.getPrimaryDisplay();
  const overlay = cfg.mode === 'overlay';
  const b = overlay ? d.workArea : d.bounds;
  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, show: false, skipTaskbar: true, focusable: false, resizable: false, movable: false, hasShadow: false,
    transparent: overlay, backgroundColor: overlay ? '#00000000' : '#04050d',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (cfg.hidden) return;
    if (overlay) { win.setAlwaysOnTop(true, 'floating'); win.setIgnoreMouseEvents(true); win.showInactive(); }
    else { win.showInactive(); try { attachToDesktop(win, d); } catch (e) { note('Could not attach to the desktop: ' + e.message); } }
  });
}

/* ---------- Spotify via Windows media session ---------- */
function startMedia() {
  const script = app.isPackaged ? path.join(process.resourcesPath, 'media.ps1') : path.join(__dirname, 'media.ps1');
  ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
  let buf = '';
  ps.stdout.setEncoding('utf8');
  ps.stdout.on('data', (d) => {
    buf += d; let n;
    while ((n = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, n).trim(); buf = buf.slice(n + 1); if (l) onMedia(l); }
  });
  ps.on('exit', () => { if (!quitting) setTimeout(startMedia, 2000); });
}

async function onMedia(line) {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (m.none || !m.title) {
    if (curKey !== '') { curKey = ''; lastTrack = { status: 'idle', lines: [] }; send('track', lastTrack); }
    return;
  }
  const key = m.artist + '|' + m.title;
  if (key !== curKey) {
    curKey = key; cfg.offset = 0; send('cfg', cfg); rebuild();
    lastTrack = { title: m.title, artist: m.artist, status: 'loading', lines: [] };
    send('track', lastTrack);
    const lines = await getLyrics(m, key).catch(() => []);
    if (curKey !== key) return;
    lastTrack = { ...lastTrack, status: lines.length ? 'ok' : 'none', lines };
    send('track', lastTrack);
  }
  let pos = m.pos;
  if (m.playing && m.lu > 0) pos += (m.ts - m.lu) / 1000;
  lastPos = { pos: Math.max(0, m.end ? Math.min(pos, m.end) : pos), playing: !!m.playing };
  send('pos', lastPos);
}

/* ---------- lyrics (LRCLIB, synced LRC) ---------- */
function parseLrc(txt) {
  const out = [];
  for (const raw of (txt || '').split(/\r?\n/)) {
    const ts = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!ts.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    ts.forEach((t) => out.push({ t: +t[1] * 60 + +t[2], text }));
  }
  return out.sort((a, b) => a.t - b.t);
}

async function getLyrics(m, key) {
  const dir = path.join(app.getPath('userData'), 'cache'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, crypto.createHash('md5').update(key).digest('hex') + '.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const H = { headers: { 'User-Agent': 'lyric-wallpaper/1.0' } };
  const base = 'https://lrclib.net/api/';
  let j = null;
  try {
    const q = new URLSearchParams({ artist_name: m.artist, track_name: m.title, album_name: m.album || '', duration: Math.round(m.end || 0) });
    const r = await fetch(base + 'get?' + q, H); if (r.ok) j = await r.json();
  } catch {}
  if (!j || !j.syncedLyrics) {
    try {
      const clean = m.title.replace(/\s*[-(].*(remaster|version|live|edit|mix).*$/i, '');
      const r = await fetch(base + 'search?' + new URLSearchParams({ track_name: clean, artist_name: m.artist.split(/[,&]/)[0] }), H);
      const gap = (x) => Math.abs((x.duration || 0) - (m.end || 0));   // closest length = same recording
      if (r.ok) j = (await r.json()).filter((x) => x.syncedLyrics).sort((a, b) => gap(a) - gap(b))[0] || null;
    } catch {}
  }
  const lines = parseLrc(j && j.syncedLyrics);
  if (lines.length) fs.writeFileSync(file, JSON.stringify(lines));
  return lines;
}

/* ---------- tray ---------- */
function trayIcon() {
  const s = 32, b = Buffer.alloc(s * s * 4);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = x - 15.5, dy = y - 15.5, d = Math.hypot(dx, dy), arm = Math.min(Math.abs(dx), Math.abs(dy)) < 2.2 ? 1 : 0;
    const a = Math.min(1, Math.max(0, 1 - d / 14) * arm + Math.max(0, 1 - d / 4.5)) * 255, i = (y * s + x) * 4;
    b[i] = 255; b[i + 1] = 235; b[i + 2] = 200; b[i + 3] = a;
  }
  return nativeImage.createFromBitmap(b, { width: s, height: s });
}
const set = (k, v) => { cfg[k] = v; save(); if (k === 'mode') makeWin(); else send('cfg', cfg); rebuild(); };
const nudge = (d) => { cfg.offset = +(cfg.offset + d).toFixed(2); send('cfg', cfg); rebuild(); };
function rebuild() {
  const rad = (arr, key) => arr.map((x) => { const [v, l] = Array.isArray(x) ? x : [x, x]; return { label: l, type: 'radio', checked: cfg[key] === v, click: () => set(key, v) }; });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Theme', submenu: rad(THEMES, 'theme') },
    { label: 'Mode', submenu: rad([['wallpaper', 'Wallpaper (behind icons)'], ['overlay', 'Overlay (over windows)']], 'mode') },
    { label: 'Font', submenu: rad(FONTS, 'font') },
    { label: 'Text size', submenu: [
      { label: 'Larger', click: () => set('scale', Math.min(2, +(cfg.scale + 0.1).toFixed(2))) },
      { label: 'Smaller', click: () => set('scale', Math.max(0.5, +(cfg.scale - 0.1).toFixed(2))) },
      { label: 'Reset', click: () => set('scale', 1) }] },
    { label: `Lyrics timing: ${cfg.offset >= 0 ? '+' : ''}${cfg.offset}s`, submenu: [
      { label: 'Earlier  (Ctrl+Alt+Left)', click: () => nudge(0.25) },
      { label: 'Later  (Ctrl+Alt+Right)', click: () => nudge(-0.25) },
      { label: 'Reset', click: () => { cfg.offset = 0; send('cfg', cfg); rebuild(); } }] },
    { type: 'separator' },
    { label: 'Show lyrics', type: 'checkbox', checked: !cfg.hidden, click: (i) => { cfg.hidden = !i.checked; cfg.hidden ? win.hide() : makeWin(); } },
    { label: 'Start with Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]));
}

/* ---------- boot ---------- */
app.whenReady().then(() => {
  load();
  ipcMain.on('ready', () => { send('cfg', cfg); send('track', lastTrack); if (lastPos) send('pos', lastPos); });
  tray = new Tray(trayIcon()); tray.setToolTip('Lyric Wallpaper'); rebuild();
  makeWin(); startMedia();
  globalShortcut.register('Control+Alt+Left', () => nudge(0.25));
  globalShortcut.register('Control+Alt+Right', () => nudge(-0.25));
  globalShortcut.register('Control+Alt+T', () => { const i = THEMES.findIndex((t) => t[0] === cfg.theme); set('theme', THEMES[(i + 1) % THEMES.length][0]); });
  let tmr; screen.on('display-metrics-changed', () => { clearTimeout(tmr); tmr = setTimeout(() => { if (!cfg.hidden) makeWin(); }, 800); });
});
app.on('window-all-closed', (e) => e.preventDefault());
app.on('before-quit', () => { quitting = true; if (ps) ps.kill(); globalShortcut.unregisterAll(); });
