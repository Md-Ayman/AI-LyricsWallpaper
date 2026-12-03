/* Lyric Wallpaper renderer: one canvas, four themes. Add a theme = add one entry to `themes`. */
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, nebula = null;
let cfg = { theme: 'constellation', mode: 'wallpaper', scale: 1, font: 'Segoe UI', offset: 0, showMeta: true, metaCorner: 'bl', showCover: true, dim: 0.35, wallUrl: null, wallType: null, fonts: [] };
let track = { status: 'idle', title: '', artist: '', lines: [] };
let base = { pos: 0, at: performance.now(), playing: false };
const clo = new Map();                       // constellation layout cache

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const rng = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const F = () => `"${cfg.font}", "Segoe UI", sans-serif`;
const T = () => base.pos + (base.playing ? (performance.now() - base.at) / 1000 : 0) + (cfg.offset || 0);
const wp = (o, t) => clamp((t - o.a) / (o.b - o.a));

function resize() {
  DPR = window.devicePixelRatio || 1; W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); nebula = null; clo.clear();
}
addEventListener('resize', resize); resize();

/* ---------- data in ---------- */
// Spread each line's duration across its words, weighted by word length (LRC only has line times).
function prep(t) {
  const L = t.lines || [];
  L.forEach((l, i) => {
    const ws = l.text.split(/\s+/).filter(Boolean), wt = ws.map((w) => w.length + 1.5), tot = wt.reduce((a, b) => a + b, 0) || 1;
    const gap = (L[i + 1] ? L[i + 1].t : l.t + 6) - l.t;
    const dur = Math.max(0.6, Math.min(gap - 0.08, Math.max(1.6, ws.length * 0.5 + 0.6)));
    let a = l.t;
    l.words = ws.map((w, k) => { const d = dur * wt[k] / tot, o = { w, a, b: a + d }; a += d; return o; });
    l.end = l.t + dur;
  });
  return { ...t, lines: L };
}
api.onCfg((c) => { cfg = c; clo.clear(); applyBg(); loadFonts(); });
api.onTrack((t) => { track = prep(t); clo.clear(); setCover(t.cover || ''); });
api.onPos((p) => {
  const now = performance.now(), pred = base.pos + (base.playing ? (now - base.at) / 1000 : 0);
  if (!p.playing || !base.playing || Math.abs(pred - p.pos) > 0.35) base = { pos: p.pos, at: now, playing: p.playing };
});

/* ---------- helpers ---------- */
function wrap(ws, maxW) {
  const sp = ctx.measureText(' ').width, rows = []; let row = { it: [], w: 0 };
  ws.forEach((o, i) => {
    const w = ctx.measureText(o.w).width;
    if (row.it.length && row.w + sp + w > maxW) { rows.push(row); row = { it: [], w: 0 }; }
    const x = row.it.length ? row.w + sp : 0; row.it.push({ i, w, x }); row.w = x + w;
  });
  if (row.it.length) rows.push(row);
  return rows;
}
function kword(txt, x, y, w, p, dim, lit, h) {          // karaoke sweep: dim word, lit word clipped to progress
  ctx.fillStyle = dim; ctx.fillText(txt, x, y);
  if (p > 0) { ctx.save(); ctx.beginPath(); ctx.rect(x - 2, y - h, w * p + 2, h * 2); ctx.clip(); ctx.fillStyle = lit; ctx.fillText(txt, x, y); ctx.restore(); }
}
function msg(u, text) {
  ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `300 ${u * 0.018 * cfg.scale}px ${F()}`; ctx.fillStyle = 'rgba(200,215,255,.45)'; ctx.fillText(text, W / 2, H / 2);
}
function meta(u) {
  if (!cfg.showMeta || !track.title) return;
  const c = cfg.metaCorner || 'bl', R = c[1] === 'r', Tp = c[0] === 't', mx = W * 0.035, my = H * (Tp ? 0.05 : 0.075);
  const cs = cfg.showCover && coverImg ? u * 0.05 : 0, gap = cs ? u * 0.01 : 0, tf = u * 0.0105, af = u * 0.009, mw = W * 0.3;
  const fit = (t) => { while (t.length > 3 && ctx.measureText(t).width > mw) t = t.slice(0, -2); return t; };
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.font = `600 ${tf}px ${F()}`; const t1 = fit(track.title), w1 = ctx.measureText(t1).width;
  ctx.font = `400 ${af}px ${F()}`; const t2 = fit(track.artist || ''), w2 = ctx.measureText(t2).width;
  const bw = cs + gap + Math.max(w1, w2), bh = Math.max(cs, tf + af * 1.6), x0 = R ? W - mx - bw : mx, y0 = Tp ? my : H - my - bh;
  if (cs) cover(x0, y0, cs, cs * 0.12);
  const tx = x0 + cs + gap, ty = y0 + (bh - (tf + af * 1.6)) / 2 + tf;
  ctx.font = `600 ${tf}px ${F()}`; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillText(t1, tx, ty);
  ctx.font = `400 ${af}px ${F()}`; ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillText(t2, tx, ty + af * 1.6);
}

/* ---------- space background ---------- */
const stars = Array.from({ length: 280 }, (_, i) => { const r = rng(i + 1); return { x: r(), y: r(), z: r() * 0.9 + 0.1, p: r() * 6.28, s: r() * 1.2 + 0.4 }; });
function makeNebula() {
  nebula = document.createElement('canvas'); nebula.width = W; nebula.height = H;
  const g = nebula.getContext('2d'); g.fillStyle = '#04050d'; g.fillRect(0, 0, W, H);
  [[.18, .3, .55, '95,70,210'], [.82, .72, .6, '30,120,220'], [.62, .12, .35, '170,60,170']].forEach(([x, y, r, c]) => {
    const gr = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * Math.max(W, H));
    gr.addColorStop(0, `rgba(${c},.2)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  });
}
function space(c) {
  if (!nebula) makeNebula();
  ctx.drawImage(nebula, 0, 0);
  for (const s of stars) {
    const x = (((s.x * W + c * 3 * s.z) % W) + W) % W, a = 0.25 + 0.55 * s.z * (0.6 + 0.4 * Math.sin(c * s.s + s.p));
    ctx.fillStyle = `rgba(210,225,255,${a})`; ctx.fillRect(x, s.y * H, s.z * 1.8, s.z * 1.8);
  }
  const ph = (c % 11) / 1.1;                              // a shooting star every 11 s
  if (ph < 1) {
    const R = rng(Math.floor(c / 11) + 5), x = R() * W * 0.7 + ph * W * 0.25, y = R() * H * 0.4 + ph * H * 0.18;
    const g = ctx.createLinearGradient(x, y, x - 90, y - 36); g.addColorStop(0, `rgba(255,255,255,${1 - ph})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 90, y - 36); ctx.stroke();
  }
}

/* ---------- constellation ---------- */
function cLayout(L, i, u) {
  if (clo.has(i)) return clo.get(i);
  const R = rng(i * 97 + 13);
  let fs = u * 0.0175 * cfg.scale; ctx.font = `300 ${fs}px ${F()}`;
  let ws = L.words.map((o) => ctx.measureText(o.w).width + fs * 1.7);
  const tot = ws.reduce((a, b) => a + b, 0), k = Math.min(1, (W * 0.72) / tot);
  fs *= k; ws = ws.map((w) => w * k);
  let x = (W - tot * k) / 2; const ph = R() * 6;
  const p = L.words.map((o, j) => {
    const cx = x + ws[j] / 2; x += ws[j];
    return { x: cx, y: H * 0.46 + Math.sin(j * 0.85 + ph) * H * 0.065 + (R() - 0.5) * H * 0.07, up: j % 2 === 1 };
  });
  const lo = { fs, p }; clo.set(i, lo); return lo;
}
function cDraw(L, i, t, a, clock, u) {
  if (a <= 0.01) return;
  const { fs, p } = cLayout(L, i, u);
  ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `300 ${fs}px ${F()}`;
  for (let k = 1; k < p.length; k++) {
    const A = p[k - 1], B = p[k], pr = ease(wp(L.words[k], t));
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(150,190,255,.08)'; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
    if (pr > 0) { ctx.strokeStyle = 'rgba(160,200,255,.6)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(A.x + (B.x - A.x) * pr, A.y + (B.y - A.y) * pr); ctx.stroke(); }
  }
  L.words.forEach((o, k) => {
    const s = p[k], e = ease((t - o.a) / 0.35), on = t >= o.a && t < o.b;
    const r = 3 + 3 * e + (on ? 1.4 + 0.7 * Math.sin(clock * 8) : 0);
    if (e > 0) {
      const h = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, fs * 1.5);
      h.addColorStop(0, `rgba(150,190,255,${(on ? 0.45 : 0.2) * e})`); h.addColorStop(1, 'rgba(150,190,255,0)');
      ctx.fillStyle = h; ctx.fillRect(s.x - fs * 1.5, s.y - fs * 1.5, fs * 3, fs * 3);
      const n = fs * 0.55 * e; ctx.strokeStyle = `rgba(255,255,255,${0.5 * e})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(s.x - n, s.y); ctx.lineTo(s.x + n, s.y); ctx.moveTo(s.x, s.y - n); ctx.lineTo(s.x, s.y + n); ctx.stroke();
    }
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.65 * e})`; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = `rgba(${200 + 55 * e},${215 + 40 * e},255,${0.3 + 0.65 * e})`;
    ctx.fillText(o.w, s.x, s.y + (s.up ? -1 : 1) * fs * 1.35);
  });
}
const gapFade = (L, t) => 1 - clamp((t - L.end - 1.4) / 1.2);   // line fades out during long instrumental gaps

/* ---------- themes ---------- */
const themes = {
  constellation: {
    bg: (c) => space(c),
    draw(S) {
      const { cur, prev, t, u } = S;
      if (prev) cDraw(prev, S.i - 1, t, (1 - clamp(S.age / 0.9)) * gapFade(prev, t), S.clock, u);
      if (cur) cDraw(cur, S.i, t, ease(S.age / 0.4) * gapFade(cur, t), S.clock, u);
      if (cur && S.nx) {
        ctx.globalAlpha = 0.9 * gapFade(cur, t); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `300 ${u * 0.012 * cfg.scale}px ${F()}`; ctx.fillStyle = 'rgba(180,200,255,.38)'; ctx.fillText(S.nx.text, W / 2, H * 0.88);
      }
    }
  },
  minimal: {
    bg: () => { ctx.fillStyle = '#0a0a0c'; ctx.fillRect(0, 0, W, H); },
    draw(S) {
      const L = S.cur; if (!L) return;
      const fs = S.u * 0.032 * cfg.scale;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = `600 ${fs}px ${F()}`;
      const rows = wrap(L.words, W * 0.7), lh = fs * 1.38, h = rows.length * lh, y0 = H / 2 - h / 2 + lh / 2, e = ease(S.age / 0.45);
      ctx.save(); ctx.globalAlpha = e; ctx.translate(0, (1 - e) * fs * 0.5);
      rows.forEach((r, ri) => { const x0 = (W - r.w) / 2; r.it.forEach((it) => { const o = L.words[it.i]; kword(o.w, x0 + it.x, y0 + ri * lh, it.w, wp(o, S.t), 'rgba(255,255,255,.2)', '#fff', fs); }); });
      ctx.restore(); ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.font = `400 ${fs * 0.5}px ${F()}`; ctx.fillStyle = 'rgba(255,255,255,.18)';
      if (S.prev) ctx.fillText(S.prev.text, W / 2, H / 2 - h / 2 - fs * 0.9);
      if (S.nx) ctx.fillText(S.nx.text, W / 2, H / 2 + h / 2 + fs * 0.9);
    }
  },
  kinetic: {
    bg: (c) => {
      ctx.fillStyle = '#0b0a12'; ctx.fillRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W / 2, H * 0.6, 0, W / 2, H * 0.6, W * 0.6), h = 260 + 25 * Math.sin(c * 0.2);
      g.addColorStop(0, `hsla(${h},70%,35%,.28)`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    },
    draw(S) {
      const L = S.cur; if (!L) return;
      const fs = S.u * 0.058 * cfg.scale; ctx.font = `800 ${fs}px ${F()}`; ctx.textBaseline = 'middle';
      const rows = wrap(L.words, W * 0.8), lh = fs * 1.2, y0 = H / 2 - rows.length * lh / 2 + lh / 2, hue = (S.i * 37 + 200) % 360;
      ctx.globalAlpha = ease(S.age / 0.3);
      rows.forEach((r, ri) => {
        const x0 = (W - r.w) / 2;
        r.it.forEach((it) => {
          const o = L.words[it.i], p = wp(o, S.t), on = p > 0 && p < 1, pop = on ? 1 + 0.16 * Math.sin(Math.PI * Math.min(1, p * 1.6)) : 1;
          ctx.save(); ctx.translate(x0 + it.x + it.w / 2, y0 + ri * lh); ctx.scale(pop, pop); ctx.textAlign = 'center';
          ctx.shadowColor = `hsl(${hue} 90% 60%)`; ctx.shadowBlur = p > 0 ? (on ? 36 : 14) : 0;
          ctx.fillStyle = p > 0 ? `hsl(${hue} ${on ? 95 : 20}% ${on ? 72 : 92}%)` : 'rgba(255,255,255,.16)';
          ctx.fillText(o.w, 0, 0); ctx.restore();
        });
      });
    }
  },
  code: {
    bg: () => { ctx.fillStyle = '#0d1117'; ctx.fillRect(0, 0, W, H); },
    draw(S) {
      const L = S.cur; if (!L) return;
      const mono = 'Consolas, "Cascadia Mono", monospace'; let f = S.u * 0.0155 * cfg.scale;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = `${f}px ${mono}`;
      const w = ctx.measureText('> ' + L.text).width; if (w > W * 0.76) { f *= (W * 0.76) / w; ctx.font = `${f}px ${mono}`; }
      const x = W * 0.12, y = H * 0.5, lh = f * 1.9;
      for (let k = 1; k <= 4; k++) { const l = track.lines[S.i - k]; if (!l || !l.text) continue; ctx.fillStyle = `rgba(139,148,158,${0.5 - k * 0.1})`; ctx.fillText('// ' + l.text, x, y - k * lh); }
      const n = Math.floor(L.text.length * clamp((S.t - L.t) / Math.max(0.5, L.end - L.t))), px = x + ctx.measureText('> ').width, typed = L.text.slice(0, n);
      ctx.fillStyle = '#3fb950'; ctx.fillText('>', x, y); ctx.fillStyle = '#e6edf3'; ctx.fillText(typed, px, y);
      if (Math.floor(S.clock * 2) % 2 === 0 || n < L.text.length) { ctx.fillStyle = '#ff5555'; ctx.fillRect(px + ctx.measureText(typed).width + 2, y - f * 0.6, f * 0.55, f * 1.2); }
      if (S.nx) { ctx.fillStyle = 'rgba(139,148,158,.3)'; ctx.fillText('// ' + S.nx.text, x, y + lh); }
    }
  }
};

/* ---------- v1.1: backgrounds, fonts, cover art, new themes ---------- */
const bgv = document.getElementById('bgv'), bgi = document.getElementById('bgi'), loadedF = new Set();
let coverImg = null, coverSrc = '', cols = ['91,63,208', '30,120,220', '170,60,170', '18,18,42'];
function applyBg() {
  const on = cfg.mode === 'wallpaper' && cfg.wallUrl;
  bgv.style.display = bgi.style.display = 'none';
  if (!on || cfg.wallType === 'video') { bgi.removeAttribute('src'); bgi.dataset.u = ''; }
  if (!on || cfg.wallType !== 'video') { bgv.removeAttribute('src'); bgv.dataset.u = ''; }
  if (!on) return;
  if (cfg.wallType === 'video') { if (bgv.dataset.u !== cfg.wallUrl) { bgv.src = cfg.wallUrl; bgv.dataset.u = cfg.wallUrl; bgv.play().catch(() => {}); } bgv.style.display = 'block'; }
  else { if (bgi.dataset.u !== cfg.wallUrl) { bgi.src = cfg.wallUrl; bgi.dataset.u = cfg.wallUrl; } bgi.style.display = 'block'; }
}
function loadFonts() {
  (cfg.fonts || []).forEach((f) => {
    if (loadedF.has(f.name)) return; loadedF.add(f.name);
    new FontFace(f.name, `url("${f.url}")`).load().then((ff) => document.fonts.add(ff)).catch(() => loadedF.delete(f.name));
  });
}
function setCover(src) {
  if (src === coverSrc) return; coverSrc = src; coverImg = null; if (!src) return;
  const i = new Image();
  i.onload = () => {
    coverImg = i; const c = document.createElement('canvas'); c.width = c.height = 2; const g = c.getContext('2d');
    g.drawImage(i, 0, 0, 2, 2); const d = g.getImageData(0, 0, 2, 2).data; cols = [0, 1, 2, 3].map((k) => `${d[k * 4]},${d[k * 4 + 1]},${d[k * 4 + 2]}`);
  };
  i.src = src;
}
function cover(x, y, s, r) { ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, s, s, r); ctx.clip(); ctx.drawImage(coverImg, x, y, s, s); ctx.restore(); }

// Generic karaoke text block. o: fs(rel size), w(weight), mw(max width rel), x(left rel), al('l'|'c'), y(rel), dim, lit, sub, pre(hook)
function block(S, o) {
  const L = S.cur, fs = S.u * o.fs * cfg.scale;
  ctx.font = `${o.w || 600} ${fs}px ${F()}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const rows = wrap(L.words, W * o.mw), lh = fs * 1.35, h = rows.length * lh, top = H * (o.y || 0.5) - h / 2, e = ease(S.age / 0.45), sx = o.al === 'l' ? W * o.x : W / 2;
  ctx.save(); ctx.globalAlpha = e; ctx.translate(0, (1 - e) * fs * 0.4);
  rows.forEach((r, ri) => {
    const x0 = o.al === 'l' ? sx : (W - r.w) / 2, y = top + ri * lh + lh / 2;
    r.it.forEach((it) => { const w = L.words[it.i], p = wp(w, S.t); if (o.pre) o.pre(x0 + it.x, y, w, p, it.w, fs); kword(w.w, x0 + it.x, y, it.w, p, o.dim, o.lit, fs); });
  });
  ctx.restore(); ctx.globalAlpha = 1; ctx.font = `400 ${fs * 0.5}px ${F()}`; ctx.fillStyle = o.sub || 'rgba(255,255,255,.2)'; ctx.textAlign = o.al === 'l' ? 'left' : 'center';
  if (S.prev) ctx.fillText(S.prev.text, sx, top - fs * 0.6);
  if (S.nx) ctx.fillText(S.nx.text, sx, top + h + fs * 0.7);
  ctx.textAlign = 'left';
}

const OUT = '#2b1a1e', BLU = '#4a72b4', CRM = '#f4ead2';
const aStars = Array.from({ length: 240 }, (_, i) => { const r = rng(i + 301); return { x: r(), y: r() * 0.92, s: r() * 1.6 + 0.5, c: ['#fff', '#fff', '#fff', '#ffe9a8', '#8fe3ff', '#ffb27a'][Math.floor(r() * 6)], p: r() * 6.28 }; });
const aPl = [[0.6, 0.06, 0.022, '#8fbf55', '#d8c44a'], [0.7, 0.24, 0.016, '#ff9a3c', '#ffd27a'], [0.86, 0.2, 0.03, '#f08a2c', '#4aa0b8'], [0.93, 0.3, 0.007, '#ffd34a'], [0.66, 0.12, 0.006, '#ff9a3c'], [0.5, 0.3, 0.006, '#ffd34a']];
function sp(x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, d = k % 2 ? r * 0.35 : r; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } ctx.closePath(); ctx.fill(); }
function limb(a, b, c, d, w, base, hi) {
  ctx.lineCap = 'round'; ctx.strokeStyle = OUT; ctx.lineWidth = w + 6; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
  ctx.strokeStyle = base; ctx.lineWidth = w; ctx.stroke();
  ctx.strokeStyle = hi; ctx.lineWidth = w * 0.38; ctx.beginPath(); ctx.moveTo(a - w * 0.18, b - w * 0.18); ctx.lineTo(c - w * 0.18, d - w * 0.18); ctx.stroke();
}
function blob(x, y, r, base, hi) {
  ctx.lineWidth = 3; ctx.strokeStyle = OUT; ctx.fillStyle = base; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = hi; ctx.lineWidth = r * 0.18; ctx.beginPath(); ctx.arc(x, y, r * 0.72, 3.4, 4.6); ctx.stroke();
}
function astro(x, y, s, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.globalAlpha = 1; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = OUT;
  ctx.fillStyle = CRM; ctx.beginPath(); ctx.roundRect(-100, -45, 52, 112, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = BLU; ctx.beginPath(); ctx.roundRect(-96, 20, 44, 44, 6); ctx.fill();
  limb(48, -28, 92, 8, 30, BLU, CRM); blob(104, -18, 19, CRM, '#fff');
  limb(-14, 62, -42, 122, 50, CRM, '#fff8e6'); limb(-42, 122, -34, 190, 44, BLU, CRM); ctx.fillStyle = BLU; ctx.beginPath(); ctx.ellipse(-26, 206, 30, 19, 0.2, 0, 6.283); ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
  limb(32, 62, 72, 112, 50, CRM, '#fff8e6'); limb(72, 112, 72, 184, 44, BLU, CRM); ctx.fillStyle = BLU; ctx.beginPath(); ctx.ellipse(88, 200, 30, 19, 0.2, 0, 6.283); ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = CRM; ctx.beginPath(); ctx.roundRect(-52, -52, 112, 125, 30); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(-52, -52, 112, 125, 30); ctx.clip(); ctx.fillStyle = BLU; ctx.beginPath(); ctx.ellipse(55, 78, 55, 45, 0, 0, 6.283); ctx.fill(); ctx.restore();
  ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-52, -52, 112, 125, 30); ctx.stroke();
  blob(12, 12, 9, '#d94a3a', '#f08a7a'); blob(-20, 2, 9, '#3b5bd6', '#7f9bff'); blob(40, 24, 7, '#d94a3a', '#f08a7a');
  limb(-34, -30, -72, -100, 36, BLU, CRM); limb(-72, -100, -64, -152, 34, BLU, CRM); blob(-62, -168, 24, CRM, '#fff');
  blob(-8, -84, 48, CRM, '#fff');
  ctx.fillStyle = '#2a1c20'; ctx.beginPath(); ctx.ellipse(-2, -84, 34, 38, -0.2, 0, 6.283); ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = '#f0902c'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(-2, -84, 37, -1.1, 0.9); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-14, -98, 8, 5, -0.5, 0, 6.283); ctx.fill();
  ctx.restore();
}

const petals = Array.from({ length: 46 }, (_, i) => { const r = rng(i + 99); return { x: r(), y: r(), s: r() * 5 + 3, v: r() * 0.04 + 0.025, p: r() * 6.28, sw: r() * 0.3 + 0.1 }; });
const city = (() => { const r = rng(7), a = []; let x = 0; while (x < 1) { const w = r() * 0.035 + 0.015; a.push({ x, w, h: r() * 0.16 + 0.05 }); x += w; } return a; })();

let acK = '', acC = '255,255,255', cbK = '', cbC = null;
function accent() {
  const k = cols.join('|'); if (k !== acK) {
    acK = k; let best = cols[0], bs = -1;
    cols.forEach((cl) => { const [r, g, b] = cl.split(',').map(Number), v = Math.max(r, g, b) - Math.min(r, g, b) + Math.max(r, g, b) * 0.25; if (v > bs) { bs = v; best = cl; } });
    acC = best.split(',').map((v) => Math.round(+v + (255 - v) * 0.45)).join(',');
  }
  return acC;
}
function coverBg() {                                   // blurred, enlarged cover (cached)
  const k = coverSrc + W + 'x' + H + (coverImg ? 1 : 0);
  if (cbK !== k) {
    cbK = k; cbC = null;
    if (coverImg) {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), sc = Math.max(W, H) / Math.min(coverImg.width, coverImg.height) * 1.25;
      g.filter = 'blur(60px) saturate(1.5)'; g.drawImage(coverImg, (W - coverImg.width * sc) / 2, (H - coverImg.height * sc) / 2, coverImg.width * sc, coverImg.height * sc); cbC = c;
    }
  }
  return cbC;
}

Object.assign(themes, {
  astronaut: {
    bg: (c) => {
      ctx.fillStyle = '#07070c'; ctx.fillRect(0, 0, W, H); const u = Math.min(W, H * 1.8);
      aStars.forEach((s) => { ctx.globalAlpha = 0.45 + 0.55 * Math.sin(c * s.s + s.p) ** 2; ctx.fillStyle = s.c; ctx.fillRect(s.x * W, s.y * H, s.s, s.s); }); ctx.globalAlpha = 1;
      aPl.forEach(([x, y, r, c1, c2]) => { const R = u * r; ctx.fillStyle = c1; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x * W, y * H, R, 0, 6.283); ctx.fill(); ctx.stroke(); if (c2) { ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(x * W + R * 0.3, y * H - R * 0.1, R * 0.4, 0, 6.283); ctx.fill(); } });
      sp(W * 0.575, H * 0.17, u * 0.008, '#35c0f0'); sp(W * 0.68, H * 0.31, u * 0.006, '#35c0f0'); sp(W * 0.63, H * 0.2, u * 0.005, '#ff7a4a');
      ctx.strokeStyle = CRM; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W * 0.5, 0); ctx.quadraticCurveTo(W * 0.51, H * 0.1, W * 0.535, H * 0.12); ctx.lineTo(W * 0.545, H * 0.19); ctx.stroke(); ctx.fillStyle = '#35c0f0'; ctx.beginPath(); ctx.arc(W * 0.545, H * 0.19, 5, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#10121f'; ctx.strokeStyle = CRM; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(W / 2, H * 1.9, W * 1.1, H, 0, 0, 6.283); ctx.fill(); ctx.stroke();
      astro(W * 0.77, H * 0.47 + Math.sin(c * 0.7) * H * 0.015, H * 0.0015, Math.sin(c * 0.4) * 0.07 + 0.12);
    },
    draw(S) { if (S.cur) block(S, { fs: 0.034, w: 700, mw: 0.52, x: 0.08, al: 'l', y: 0.5, dim: 'rgba(244,234,210,.22)', lit: '#f4ead2' }); }
  },
  anime: {
    bg: (c) => {
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1d1a4d'); g.addColorStop(0.45, '#9a4f9f'); g.addColorStop(0.75, '#f7a38e'); g.addColorStop(1, '#ffd9a8');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const mx = W * 0.74, my = H * 0.3, mr = Math.min(W, H) * 0.11, gl = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 3);
      gl.addColorStop(0, 'rgba(255,240,230,.45)'); gl.addColorStop(1, 'rgba(255,240,230,0)'); ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff6ee'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#1a1038'; city.forEach((b) => ctx.fillRect(b.x * W, H - b.h * H, b.w * W + 1, b.h * H));
      petals.forEach((p) => {
        const y = ((p.y + c * p.v) % 1.1) * H - H * 0.05, x = (((p.x * W + Math.sin(c * 0.6 + p.p) * 50 - c * 4 * p.s) % W) + W) % W;
        ctx.save(); ctx.translate(x, y); ctx.rotate(c * p.sw + p.p); ctx.fillStyle = 'rgba(255,200,220,.85)';
        ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, 6.283); ctx.fill(); ctx.restore();
      });
    },
    draw(S) {
      if (!S.cur) return;
      block(S, { fs: 0.038, w: 800, mw: 0.7, al: 'c', y: 0.55, dim: 'rgba(255,255,255,.6)', lit: '#ffe3f1', sub: 'rgba(255,255,255,.6)',
        pre: (x, y, w, p, wd, fs) => { ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = fs * 0.16; ctx.strokeStyle = 'rgba(110,35,105,.85)'; ctx.strokeText(w.w, x, y); ctx.restore(); } });
    }
  },
  vaporwave: {
    bg: (c) => {
      const bgg = ctx.createLinearGradient(0, 0, 0, H); bgg.addColorStop(0, '#1a0536'); bgg.addColorStop(0.58, '#5a1670'); bgg.addColorStop(0.58, '#12061f'); bgg.addColorStop(1, '#07040c'); ctx.fillStyle = bgg; ctx.fillRect(0, 0, W, H);
      const hz = H * 0.58, sr = H * 0.17, sg = ctx.createLinearGradient(0, hz - sr, 0, hz); sg.addColorStop(0, '#ffe600'); sg.addColorStop(1, '#ff28b4');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(W / 2, hz, sr, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(255,40,180,.4)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let k = -14; k <= 14; k++) { ctx.moveTo(W / 2 + k * W * 0.02, hz); ctx.lineTo(W / 2 + k * W * 0.2, H); }
      const off = (c * 0.5) % 1; for (let k = 0; k < 12; k++) { const y = hz + (H - hz) * Math.pow((k + off) / 12, 2.2); ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
      if (Math.floor(c * 7) % 11 === 0) { ctx.fillStyle = 'rgba(255,40,180,.18)'; ctx.fillRect(0, (c * 977) % H, W, H * 0.03); }
    },
    draw(S) {
      if (!S.cur) return; const j = () => Math.random() - 0.5;
      block(S, { fs: 0.05, w: 900, mw: 0.8, al: 'c', y: 0.42, dim: 'rgba(255,255,255,.14)', lit: '#d7ff00', sub: 'rgba(255,60,190,.5)',
        pre: (x, y, w, p, wd, fs) => {
          if (p <= 0) return; const d = fs * (p < 1 ? 0.07 : 0.025), jx = p < 1 ? j() * fs * 0.05 : 0;
          ctx.fillStyle = 'rgba(255,30,150,.85)'; ctx.fillText(w.w, x - d + jx, y); ctx.fillStyle = 'rgba(0,240,255,.85)'; ctx.fillText(w.w, x + d + jx, y);
        } });
    }
  },
  imessage: {
    bg: () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); },
    draw(S) {
      const L = track.lines; if (!L.length) return;
      if (!track._s) { let s = 1; track._s = L.map((l, k) => { if (k && l.t - L[k - 1].t > 4) s = -s; return s; }); }
      const fs = S.u * 0.0185 * cfg.scale, colW = Math.min(W * 0.46, S.u * 0.5), cx = W / 2, pad = fs * 0.75, vp = fs * 0.5, gap = fs * 0.35, maxT = colW * 0.72 - pad * 2;
      ctx.font = `400 ${fs}px ${F()}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      const items = [];
      for (let k = Math.max(0, S.i - 6); k <= S.i; k++) if (L[k].text) items.push({ txt: L[k].text, side: track._s[k], age: S.t - L[k].t });
      if (S.nx && S.t > S.nx.t - 1) items.push({ typing: true, side: track._s[S.i + 1], age: S.t - (S.nx.t - 1) });
      items.forEach((it) => {
        if (it.typing) { it.w = fs * 2.8; it.h = fs * 1.9; return; }
        const rows = []; let row = '';
        it.txt.split(/\s+/).forEach((w) => { const t = row ? row + ' ' + w : w; if (row && ctx.measureText(t).width > maxT) { rows.push(row); row = w; } else row = t; });
        rows.push(row); it.rows = rows; it.w = Math.max(...rows.map((r) => ctx.measureText(r).width)) + pad * 2; it.h = rows.length * fs * 1.25 + vp * 2;
      });
      const last = items.length - 1, nw = items[last], e = nw ? ease(nw.age / 0.35) : 1, shift = nw ? (1 - e) * (nw.h + gap) : 0;
      let y = H * 0.84;
      for (let n = last; n >= 0; n--) {
        const it = items[n], ut = y - it.h, top = ut + (n < last ? shift : 0), x = it.side > 0 ? cx + colW / 2 - it.w : cx - colW / 2;
        ctx.save(); ctx.globalAlpha = n === last ? e : Math.max(0, 1 - (last - n) * 0.17);
        if (n === last) { const ax = it.side > 0 ? x + it.w : x, ay = top + it.h, sc = 0.85 + 0.15 * e; ctx.translate(ax, ay); ctx.scale(sc, sc); ctx.translate(-ax, -ay); }
        ctx.fillStyle = it.side > 0 ? '#0a84ff' : '#2a2a2e'; ctx.beginPath(); ctx.roundRect(x, top, it.w, it.h, Math.min(fs * 0.95, it.h / 2)); ctx.fill();
        if (it.typing) for (let d = 0; d < 3; d++) { ctx.fillStyle = `rgba(180,180,190,${0.35 + 0.55 * Math.max(0, Math.sin(S.clock * 5 - d * 0.7))})`; ctx.beginPath(); ctx.arc(x + it.w / 2 + (d - 1) * fs * 0.55, top + it.h / 2, fs * 0.17, 0, 6.283); ctx.fill(); }
        else { ctx.fillStyle = '#fff'; it.rows.forEach((r, ri) => ctx.fillText(r, x + pad, top + vp + fs * 0.625 + ri * fs * 1.25)); }
        ctx.restore(); y = ut - gap;
      }
      const hy = H * 0.08, r = fs * 1.7; ctx.globalAlpha = 1; ctx.textAlign = 'center';
      ctx.save(); ctx.beginPath(); ctx.arc(cx, hy, r, 0, 6.283); ctx.clip();
      if (cfg.showCover && coverImg) ctx.drawImage(coverImg, cx - r, hy - r, r * 2, r * 2); else { ctx.fillStyle = '#3a3a40'; ctx.fillRect(cx - r, hy - r, r * 2, r * 2); }
      ctx.restore(); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = `500 ${fs * 0.7}px ${F()}`; ctx.fillText((track.artist || '') + ' ›', cx, hy + r + fs * 0.8); ctx.textAlign = 'left';
    }
  },
  albumart: {
    bg: (c) => {
      const b = coverBg();
      if (b) { ctx.drawImage(b, -W * 0.03 + Math.sin(c * 0.15) * W * 0.02, -H * 0.03 + Math.cos(c * 0.12) * H * 0.02, W * 1.06, H * 1.06); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, 0, W, H); }
      else { ctx.fillStyle = '#0b0b10'; ctx.fillRect(0, 0, W, H); }
    },
    draw(S) {
      const L = S.cur, u = S.u, cs = u * 0.22, cx = W / 2, cy = H / 2 + Math.sin(S.clock * 0.8) * H * 0.006, a = accent(), top = cy - cs / 2, bot = cy + cs / 2;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      if (track.title) {                                                 // ghost title, masked by cover + lyrics
        const tt = track.title.toUpperCase(); let gf = u * 0.2; ctx.font = `900 ${gf}px ${F()}`; let gw = ctx.measureText(tt).width;
        if (gw > W * 0.96) { gf *= W * 0.96 / gw; ctx.font = `900 ${gf}px ${F()}`; gw = ctx.measureText(tt).width; }
        ctx.strokeStyle = `rgba(${a},.22)`; ctx.lineWidth = 2;
        for (let k = -1; k <= 1; k++) { ctx.globalAlpha = k ? 0.5 : 1; ctx.strokeText(tt, (W - gw) / 2, cy + k * gf * 0.95); }
        ctx.globalAlpha = 1;
      }
      if (L) {                                                           // lyric wraps above + below the cover, tucked behind its edges
        const ws = L.words, h = Math.ceil(ws.length / 2), rows = ws.length > 1 ? [ws.slice(0, h), ws.slice(h)] : [ws], e = ease(S.age / 0.45);
        let f = u * 0.085 * cfg.scale; ctx.font = `900 ${f}px ${F()}`;
        const wd = (r) => r.reduce((s, o) => s + ctx.measureText(o.w).width, 0) + ctx.measureText(' ').width * (r.length - 1), mx = Math.max(...rows.map(wd));
        if (mx > W * 0.92) { f *= W * 0.92 / mx; ctx.font = `900 ${f}px ${F()}`; }
        const sp = ctx.measureText(' ').width;
        rows.forEach((r, ri) => {
          const up = rows.length > 1 && ri === 0, y = up ? top - f * 0.3 - (1 - e) * f * 0.4 : bot + f * 0.3 + (1 - e) * f * 0.4;
          let x = (W - (r.reduce((s, o) => s + ctx.measureText(o.w).width, 0) + sp * (r.length - 1))) / 2; ctx.globalAlpha = e;
          r.forEach((o) => { const w = ctx.measureText(o.w).width; kword(o.w, x, y, w, wp(o, S.t), `rgba(${a},.3)`, `rgb(${a})`, f); x += w + sp; });
        });
        ctx.globalAlpha = 1;
      }
      ctx.beginPath(); ctx.roundRect(cx - cs / 2, top, cs, cs, cs * 0.04);
      if (coverImg) {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = u * 0.04; ctx.shadowOffsetY = u * 0.012; ctx.fillStyle = '#000'; ctx.fill(); ctx.restore();
        cover(cx - cs / 2, top, cs, cs * 0.04);
      } else { ctx.fillStyle = `rgba(${a},.15)`; ctx.fill(); }
    }
  },
  aura: {
    bg: (c) => {
      ctx.fillStyle = '#050508'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter'; const R = Math.max(W, H) * 0.6;
      cols.forEach((col, k) => {
        const a = c * 0.12 + k * 1.6, x = W * (0.5 + 0.38 * Math.cos(a * 1.1 + k)), y = H * (0.5 + 0.4 * Math.sin(a * 0.9));
        const g = ctx.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(${col},.55)`); g.addColorStop(1, `rgba(${col},0)`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
    },
    draw(S) {
      const L = track.lines, hasC = cfg.showCover && coverImg, u = S.u, cs = u * 0.17;
      if (hasC) {
        const x = W * 0.09, y = H / 2 - cs * 0.62;
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.roundRect(x, y, cs, cs, cs * 0.05); ctx.fill(); ctx.restore();
        cover(x, y, cs, cs * 0.05); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#fff'; ctx.font = `700 ${u * 0.012}px ${F()}`; ctx.fillText(track.title || '', x, y + cs + u * 0.024);
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `400 ${u * 0.0105}px ${F()}`; ctx.fillText(track.artist || '', x, y + cs + u * 0.042);
      }
      const xL = hasC ? W * 0.09 + cs + W * 0.07 : W * 0.1, mw = W - xL - W * 0.08, fs = u * 0.032 * cfg.scale, lh = fs * 1.75, e = S.i >= 0 ? ease(S.age / 0.55) : 1;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      for (let k = S.i - 3; k <= S.i + 5; k++) {
        const l = L[k]; if (!l || !l.text) continue;
        const d = k - S.i, y = H / 2 + d * lh + (1 - e) * lh, cur = d === 0, wt = cur ? 700 : 600;
        let f = cur ? fs : fs * 0.82; ctx.font = `${wt} ${f}px ${F()}`; const w = ctx.measureText(l.text).width;
        if (w > mw) { f *= mw / w; ctx.font = `${wt} ${f}px ${F()}`; }
        ctx.globalAlpha = cur ? 1 : Math.max(0.08, 0.42 - Math.abs(d) * 0.08); ctx.filter = cur ? 'none' : `blur(${Math.min(3, Math.abs(d) * 0.9)}px)`;
        if (cur) { let x = xL; const sp = ctx.measureText(' ').width; l.words.forEach((o) => { const ww = ctx.measureText(o.w).width; kword(o.w, x, y, ww, wp(o, S.t), 'rgba(255,255,255,.35)', '#fff', f); x += ww + sp; }); }
        else { ctx.fillStyle = '#fff'; ctx.fillText(l.text, xL, y); }
      }
      ctx.filter = 'none'; ctx.globalAlpha = 1;
    }
  }
});

/* ---------- loop ---------- */
let drawn = 0;
function frame(now) {
  if (now - drawn < 15) return requestAnimationFrame(frame);   // cap near 60 fps on high-refresh screens
  drawn = now;
  const clock = performance.now() / 1000, t = T(), u = Math.min(W, H * 1.8);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.clearRect(0, 0, W, H);
  const th = themes[cfg.theme] || themes.constellation;
  if (cfg.mode === 'wallpaper') { if (cfg.wallUrl) { ctx.fillStyle = `rgba(0,0,0,${cfg.dim ?? 0.35})`; ctx.fillRect(0, 0, W, H); } else th.bg(clock); }
  const L = track.lines; let i = -1;
  for (let k = 0; k < L.length; k++) { if (L[k].t <= t) i = k; else break; }
  const cur = i >= 0 && L[i].text ? L[i] : null;
  const S = { t, clock, u, i, cur, prev: L[i - 1] && L[i - 1].text ? L[i - 1] : null, nx: L[i + 1] && L[i + 1].text ? L[i + 1] : null, age: cur ? t - cur.t : 0 };
  if (track.status === 'ok') th.draw(S);
  else msg(u, { idle: 'Play something on Spotify', loading: 'Finding lyrics', none: 'No synced lyrics for this track' }[track.status] || '');
  ctx.globalAlpha = 1; ctx.shadowBlur = 0; meta(u);
  requestAnimationFrame(frame);
}
api.ready();
requestAnimationFrame(frame);
