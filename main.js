const { app, BrowserWindow, Tray, Menu, screen, globalShortcut, nativeImage, Notification, ipcMain, dialog } = require('electron');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

if (!app.requestSingleInstanceLock()) app.quit();

const THEMES = ['constellation', 'astronaut', 'anime', 'vaporwave', 'imessage', 'aura', 'albumart', 'minimal', 'kinetic', 'code'];
const SETTABLE = ['theme', 'mode', 'scale', 'font', 'showMeta', 'metaCorner', 'showCover', 'dim', 'hidden', 'login'];
const VID = ['.mp4', '.webm', '.m4v', '.ogv'], IMG = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.avif'], FNT = ['.ttf', '.otf', '.woff', '.woff2'];
let cfg = { theme: 'constellation', mode: 'wallpaper', scale: 1, font: 'Segoe UI', offset: 0, hidden: false,
  showMeta: true, metaCorner: 'bl', showCover: true, dim: 0.35, wallpaper: null, wallType: null, fonts: [] };
let win, ui, tray, ps, quitting = false, curKey = '';
let lastTrack = { status: 'idle', lines: [] }, lastPos = null;

/* ---------- settings ---------- */
const SF = () => path.join(app.getPath('userData'), 'settings.json');
const ok = (p) => { try { return fs.existsSync(p); } catch { return false; } };
const load = () => {
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(SF(), 'utf8'))); } catch {}
  cfg.offset = 0; cfg.hidden = false; if (cfg.theme === 'freaky') cfg.theme = 'vaporwave';
  cfg.fonts = (cfg.fonts || []).filter((f) => ok(f.file));
  if (cfg.wallpaper && !ok(cfg.wallpaper)) { cfg.wallpaper = null; cfg.wallType = null; }
};
const save = () => { const { offset, hidden, ...r } = cfg; try { fs.writeFileSync(SF(), JSON.stringify(r)); } catch {} };
const U = (p) => pathToFileURL(p).href;
const view = () => ({ ...cfg, wallUrl: cfg.wallpaper ? U(cfg.wallpaper) : null,
  fonts: cfg.fonts.map((f) => ({ name: f.name, url: U(f.file) })), login: app.getLoginItemSettings().openAtLogin });
const send = (ch, d) => [win, ui].forEach((w) => { if (w && !w.isDestroyed()) w.webContents.send(ch, d); });
const push = () => send('cfg', view());
const note = (body) => { try { new Notification({ title: 'Lyric Wallpaper', body }).show(); } catch {} };

/* ---------- wallpaper window ---------- */
let native;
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
  n.Send(progman, 0x052C, 0, 0, 0, 1000, [0]);
  const r = screen.dipToScreenRect(null, d.bounds);
  const x = r.x - n.Metric(76), y = r.y - n.Metric(77);
  const defView = n.FindEx(progman, null, 'SHELLDLL_DefView', null);
  if (defView && n.FindEx(progman, null, 'WorkerW', null)) {
    n.SetParent(hwnd, progman);
    n.PosPtr(hwnd, defView, x, y, r.width, r.height, 0x10);
    return;
  }
  let worker = null;
  const cb = n.koffi.register((h) => {
    if (n.FindEx(h, null, 'SHELLDLL_DefView', null)) worker = n.FindEx(null, h, 'WorkerW', null);
    return true;
  }, n.koffi.pointer(n.Proto));
  n.Enum(cb, 0);
  n.koffi.unregister(cb);
  if (!worker) throw new Error('desktop layer not found. Use Overlay mode.');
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

/* ---------- settings window (the app UI) ---------- */
function makeUI(show) {
  ui = new BrowserWindow({
    width: 1040, height: 700, minWidth: 920, minHeight: 640, frame: false, show: false, backgroundColor: '#0b0b0b',
    title: 'Lyric Wallpaper', webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  ui.loadFile(path.join(__dirname, 'ui', 'index.html'));
  ui.once('ready-to-show', () => { if (show) ui.show(); });
  ui.on('close', (e) => { if (!quitting) { e.preventDefault(); ui.hide(); } });
}
const openUI = () => { if (!ui || ui.isDestroyed()) makeUI(true); else { ui.show(); ui.focus(); } };

/* ---------- actions from the UI ---------- */
const copyIn = (src, sub) => {
  const d = path.join(app.getPath('userData'), sub); fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, Date.now() + path.extname(src).toLowerCase()); fs.copyFileSync(src, f); return f;
};
const rm = (p) => { try { fs.unlinkSync(p); } catch {} };
function addWall(p) {
  const e = path.extname(p).toLowerCase();
  if (!VID.includes(e) && !IMG.includes(e)) return note('Unsupported wallpaper type: ' + e);
  if (cfg.wallpaper) rm(cfg.wallpaper);
  cfg.wallpaper = copyIn(p, 'wallpapers'); cfg.wallType = VID.includes(e) ? 'video' : 'image'; save(); push();
}
function addFont(p) {
  const e = path.extname(p).toLowerCase();
  if (!FNT.includes(e)) return note('Unsupported font type: ' + e);
  const name = path.basename(p, e).replace(/[^\w ]+/g, ' ').trim() || 'Custom Font';
  const old = cfg.fonts.find((f) => f.name === name); if (old) rm(old.file);
  cfg.fonts = cfg.fonts.filter((f) => f.name !== name).concat({ name, file: copyIn(p, 'fonts') });
  cfg.font = name; save(); push();
}
function setHidden(h) { cfg.hidden = !!h; if (h) { if (win && !win.isDestroyed()) win.hide(); } else makeWin(); push(); rebuild(); }
const pick = (title, exts, fn) => dialog.showOpenDialog(ui, { title, properties: ['openFile'], filters: [{ name: title, extensions: exts }] })
  .then((r) => { if (!r.canceled && r.filePaths[0]) fn(r.filePaths[0]); });
const nudge = (d) => { cfg.offset = +(cfg.offset + d).toFixed(2); push(); };

const ACT = {
  set([k, v]) {
    if (!SETTABLE.includes(k)) return;
    if (k === 'hidden') return setHidden(v);
    if (k === 'login') { app.setLoginItemSettings({ openAtLogin: !!v, args: ['--hidden'] }); return push(); }
    cfg[k] = v; save(); if (k === 'mode') makeWin(); push();
  },
  nudge, resetOffset() { cfg.offset = 0; push(); },
  pickWall() { pick('Images & video', [...IMG, ...VID].map((e) => e.slice(1)), addWall); },
  pickFont() { pick('Fonts', FNT.map((e) => e.slice(1)), addFont); },
  wallFile: addWall, fontFile: addFont,
  clearWall() { if (cfg.wallpaper) rm(cfg.wallpaper); cfg.wallpaper = null; cfg.wallType = null; save(); push(); },
  removeFont(name) {
    const f = cfg.fonts.find((x) => x.name === name); if (!f) return;
    rm(f.file); cfg.fonts = cfg.fonts.filter((x) => x !== f); if (cfg.font === name) cfg.font = 'Segoe UI'; save(); push();
  },
  min() { ui.minimize(); }, close() { ui.hide(); }, quit() { app.quit(); }
};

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
    curKey = key; cfg.offset = 0; push();
    lastTrack = { title: m.title, artist: m.artist, status: 'loading', lines: [], cover: covers.get(key) || '' };
    send('track', lastTrack);
    getCover(m, key).then((c) => { if (c && curKey === key && lastTrack.cover !== c) { lastTrack = { ...lastTrack, cover: c }; send('track', lastTrack); } });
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

/* ---------- album cover (iTunes search, returned as data URL) ---------- */
const covers = new Map();
async function getCover(m, key) {
  if (covers.has(key)) return covers.get(key);
  try {
    const title = m.title.replace(/\s*[-(].*$/, '');
    const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: m.artist.split(/[,&]/)[0] + ' ' + title, entity: 'song', limit: '1' }));
    const u = ((await r.json()).results || [])[0]?.artworkUrl100; if (!u) return '';
    const b = Buffer.from(await (await fetch(u.replace('100x100', '600x600'))).arrayBuffer());
    const d = 'data:image/jpeg;base64,' + b.toString('base64'); covers.set(key, d); return d;
  } catch { return ''; }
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
  const H = { headers: { 'User-Agent': 'lyric-wallpaper/1.1' } };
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
      const gap = (x) => Math.abs((x.duration || 0) - (m.end || 0));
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
const nextTheme = () => ACT.set(['theme', THEMES[(THEMES.indexOf(cfg.theme) + 1) % THEMES.length]]);
function rebuild() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open settings', click: openUI },
    { label: 'Show lyrics', type: 'checkbox', checked: !cfg.hidden, click: (i) => setHidden(!i.checked) },
    { label: 'Next theme', click: nextTheme },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]));
}

/* ---------- boot ---------- */
app.on('second-instance', openUI);
app.whenReady().then(() => {
  load();
  ipcMain.on('ready', (e) => { e.sender.send('cfg', view()); e.sender.send('track', lastTrack); if (lastPos) e.sender.send('pos', lastPos); });
  ipcMain.on('act', (e, name, arg) => { if (ACT[name]) ACT[name](arg); });
  tray = new Tray(trayIcon()); tray.setToolTip('Lyric Wallpaper'); tray.on('click', openUI); rebuild();
  makeWin(); makeUI(!process.argv.includes('--hidden')); startMedia();
  globalShortcut.register('Control+Alt+Left', () => nudge(0.25));
  globalShortcut.register('Control+Alt+Right', () => nudge(-0.25));
  globalShortcut.register('Control+Alt+T', nextTheme);
  let tmr; screen.on('display-metrics-changed', () => { clearTimeout(tmr); tmr = setTimeout(() => { if (!cfg.hidden) makeWin(); }, 800); });
});
app.on('window-all-closed', (e) => e.preventDefault());
app.on('before-quit', () => { quitting = true; if (ps) ps.kill(); globalShortcut.unregisterAll(); });
