const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const TH = [
  ['constellation', 'Constellation', 'Words link into star maps', 'radial-gradient(circle at 30% 40%,#5f46d2,#04050d 70%)'],
  ['astronaut', 'Astronaut', 'Drifting spaceman + stars', 'radial-gradient(circle at 75% 45%,#f6f8fd 0 10%,transparent 11%),linear-gradient(135deg,#0b1030,#04050d)'],
  ['anime', 'Anime', 'Sakura sky, subtitle text', 'linear-gradient(#1d1a4d,#9a4f9f 50%,#ffb38a)'],
  ['vaporwave', 'Vapour Wave', 'Neon sun, grid, RGB split', 'linear-gradient(#07040c 55%,#ff28b4 56%,#d7ff00)'],
  ['imessage', 'Texting', 'iMessage bubbles + typing', 'linear-gradient(135deg,#2a2a2e 50%,#0a84ff 50%)'],
  ['aura', 'Aura', 'Cover-colour glow, scrolling', 'linear-gradient(135deg,#ff6a88,#6a5cff,#16c1d8)'],
  ['albumart', 'Album Art', 'Cover centered, blurred glow, wrapped text', 'radial-gradient(circle,#f4d35e 0 22%,#ee6c4d 23% 45%,#3d2c8d 46%)'],
  ['minimal', 'Minimal', 'Clean karaoke sweep', 'linear-gradient(135deg,#111,#2a2a2c)'],
  ['kinetic', 'Kinetic', 'Big popping words', 'linear-gradient(135deg,#0b0a12,#6a2cff)'],
  ['code', 'Code', 'Typed terminal lines', 'linear-gradient(135deg,#0d1117,#3fb950)']];
const FONTS = ['Segoe UI', 'Segoe UI Light', 'Segoe UI Black', 'Bahnschrift', 'Georgia', 'Palatino Linotype', 'Trebuchet MS', 'Impact', 'Arial Black', 'Consolas', 'Cascadia Code', 'Courier New', 'Comic Sans MS', 'Candara', 'Ink Free', 'Lucida Handwriting', 'Gabriola'];
const val = (v) => v === 'true' ? true : v === 'false' ? false : v !== '' && !isNaN(v) ? +v : v;
$('#cards').innerHTML = TH.map(([id, n, d, bg]) => `<button class="card" data-k="theme" data-v="${id}"><i style="background:${bg}"></i><b>${n}</b><small>${d}</small></button>`).join('');
$$('nav button').forEach((b) => b.onclick = () => { $$('nav button').forEach((x) => x.classList.toggle('on', x === b)); $$('.pane').forEach((p) => p.classList.toggle('show', p.id === b.dataset.p)); });
document.addEventListener('click', (e) => {
  const k = e.target.closest('[data-k]'); if (k) api.act('set', [k.dataset.k, val(k.dataset.v)]);
  const a = e.target.closest('[data-a]'); if (a) api.act(a.dataset.a, a.dataset.arg === undefined ? undefined : val(a.dataset.arg));
});
document.addEventListener('input', (e) => { const s = e.target.dataset && e.target.dataset.s; if (s) api.act('set', [s, +e.target.value]); });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); for (const f of e.dataTransfer.files) { const p = api.pathOf(f); api.act(/\.(ttf|otf|woff2?)$/i.test(p) ? 'fontFile' : 'wallFile', p); } });

let fk = '', wpk = null; const loaded = new Set();
const row = (n, custom) => `<div class="frow"><button data-k="font" data-v="${n}" style="font-family:'${n}',sans-serif">${n}</button>${custom ? `<button data-a="removeFont" data-arg="${n}">x</button>` : ''}</div>`;
api.onCfg((c) => {
  (c.fonts || []).forEach((f) => { if (loaded.has(f.name)) return; loaded.add(f.name); new FontFace(f.name, `url("${f.url}")`).load().then((ff) => document.fonts.add(ff)).catch(() => loaded.delete(f.name)); });
  const k = JSON.stringify((c.fonts || []).map((f) => f.name));
  if (k !== fk) { fk = k; $('#flist').innerHTML = FONTS.map((n) => row(n, 0)).join('') + (c.fonts || []).map((f) => row(f.name, 1)).join(''); }
  $$('[data-k]').forEach((b) => b.classList.toggle('on', String(c[b.dataset.k]) === b.dataset.v));
  $$('[data-s]').forEach((i) => { if (document.activeElement !== i) i.value = c[i.dataset.s]; i.nextElementSibling.textContent = Math.round(c[i.dataset.s] * 100) + '%'; });
  $('#off').textContent = `${c.offset >= 0 ? '+' : ''}${c.offset}s`;
  $('#pv').style.fontFamily = `"${c.font}",sans-serif`; $('#pv').style.fontSize = 26 * c.scale + 'px';
  const w = c.wallUrl || '';
  if (w !== wpk) { wpk = w; $('#wp').innerHTML = !w ? '<div class="empty">NO CUSTOM BACKGROUND<br>USING THEME ART</div>' : c.wallType === 'video' ? `<video src="${w}" muted loop autoplay></video>` : `<img src="${w}">`; }
});
api.onTrack((t) => {
  $('#tt').textContent = t.title ? `${t.title} — ${t.artist}` : 'NOTHING PLAYING';
  $('#ts').textContent = { idle: 'IDLE', loading: 'FETCHING', ok: 'SYNCED', none: 'NO LYRICS' }[t.status] || '';
  $('#cv').style.backgroundImage = t.cover ? `url(${t.cover})` : 'none';
});
api.ready();
