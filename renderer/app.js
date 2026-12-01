/* Lyric Wallpaper renderer: one canvas, four themes. Add a theme = add one entry to `themes`. */
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, nebula = null;
let cfg = { theme: 'constellation', mode: 'wallpaper', scale: 1, font: 'Segoe UI', offset: 0 };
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
api.onCfg((c) => { cfg = c; clo.clear(); });
api.onTrack((t) => { track = prep(t); clo.clear(); });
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
  if (!track.title) return;
  ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = `600 ${u * 0.0095}px ${F()}`; ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillText(track.title, W * 0.04, H * 0.94);
  ctx.font = `400 ${u * 0.0085}px ${F()}`; ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillText(track.artist, W * 0.04, H * 0.94 + u * 0.0125);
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
  let fs = u * 0.0145 * cfg.scale; ctx.font = `300 ${fs}px ${F()}`;
  let ws = L.words.map((o) => ctx.measureText(o.w).width + fs * 1.7);
  const tot = ws.reduce((a, b) => a + b, 0), k = Math.min(1, (W * 0.76) / tot);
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
    const r = 2 + 2.2 * e + (on ? 1 + 0.5 * Math.sin(clock * 8) : 0);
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

/* ---------- loop ---------- */
let drawn = 0;
function frame(now) {
  if (now - drawn < 15) return requestAnimationFrame(frame);   // cap near 60 fps on high-refresh screens
  drawn = now;
  const clock = performance.now() / 1000, t = T(), u = Math.min(W, H * 1.8);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.clearRect(0, 0, W, H);
  const th = themes[cfg.theme] || themes.constellation;
  if (cfg.mode === 'wallpaper') th.bg(clock);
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
