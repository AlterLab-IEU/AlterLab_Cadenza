// Cadenza's page: a playable first lesson, the course, the catalogue. No framework, no network: it opens from a folder.
(() => {
  const $ = (s) => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.append(e); return e; };

  // ---- the piano: twelve recorded notes, each pitched to its neighbours
  let ctx, bank, bankReady;
  const loadPiano = () => (bankReady ??= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'demo/piano.js'; s.onload = ok; s.onerror = no; document.head.append(s);
  }).then(async () => {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    bank = new Map(await Promise.all(Object.entries(window.CADENZA_PIANO).map(async ([m, b]) => [+m, await ctx.decodeAudioData(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer)])));
  }));
  const ringing = new Map();
  const strike = (m, vel = 0.8, when = 0) => {
    if (!bank) return;
    if (ctx.state !== 'running') ctx.resume();
    const root = [...bank.keys()].reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = bank.get(root); s.playbackRate.value = 2 ** ((m - root) / 12); g.gain.value = vel;
    s.connect(g).connect(ctx.destination); s.start(when); if (!when) { damp(m); ringing.set(m, g); }
  };
  const damp = (m) => { const g = ringing.get(m); if (g) { g.gain.setTargetAtTime(0, ctx.currentTime, 0.09); ringing.delete(m); } };

  // ---- Hot Cross Buns: [key, beat, beats]
  const FULL = [[64, 0, 1], [62, 1, 1], [60, 2, 2], [64, 4, 1], [62, 5, 1], [60, 6, 2], ...[8, 8.5, 9, 9.5].map((b) => [60, b, 0.5]), ...[10, 10.5, 11, 11.5].map((b) => [62, b, 0.5]), [64, 12, 1], [62, 13, 1], [60, 14, 2]];
  const NAMES = { 60: 'C', 62: 'D', 64: 'E' };
  let tune = FULL, at = 0, slips = 0, playing = 0;
  const staff = $('#staff'), say = $('#say');
  const engrave = () => {
    const small = innerWidth < 700, W = staff.clientWidth, H = staff.clientHeight, sp = small ? 9 : Math.min(12, H / 13), pad = Math.max(18, Math.min(60, W * 0.04));
    const want = small ? FULL.slice(0, 6) : FULL;
    if (want.length !== tune.length) { tune = want; at = 0; }
    const top = H / 2 - sp * 2.6, y = (p) => top + 4 * sp - (p * sp) / 2, bars = small ? 2 : 4, nw = sp * 1.18;
    staff.replaceChildren(); staff.setAttribute('viewBox', `0 0 ${W} ${H}`);
    for (let i = 0; i < 5; i++) el('path', { d: `M${pad} ${top + i * sp}H${W - pad}`, stroke: 'currentColor', 'stroke-width': 1.1, opacity: 0.8 }, staff);
    const mus = (c, x, yy, p = staff) => { el('text', { x, y: yy, 'font-size': sp * 4, fill: 'currentColor' }, p).textContent = c; };
    mus('\uE050', pad + sp * 0.8, y(2)); mus('\uE084', pad + sp * 4.6, y(6)); mus('\uE084', pad + sp * 4.6, y(2));
    const x0 = pad + sp * 8.4, bw = (W - pad - x0) / bars, X = (b) => x0 + Math.floor(b / 4) * bw + ((b % 4) * (bw - sp * 3)) / 4;
    for (let m = 1; m <= bars; m++) el('path', { d: `M${m < bars ? x0 + m * bw - sp * 1.6 : W - pad} ${top}v${4 * sp}`, stroke: 'currentColor', 'stroke-width': m < bars ? 1.2 : 4 }, staff);
    tune.forEach(([k, b, d], i) => {
      const p = { 64: 0, 62: -1, 60: -2 }[k], x = X(b), g = el('g', { class: 'n' }, staff);
      el('circle', { class: 'halo', cx: x + nw / 2, cy: y(p), r: sp * 1.55 }, g);
      if (k === 60) el('path', { d: `M${x - sp * 0.5} ${y(p)}h${nw + sp}`, stroke: 'currentColor', 'stroke-width': 1.4 }, g);
      mus(d === 2 ? '\uE0A3' : '\uE0A4', x, y(p), g);
      const beam = y(-1.5) - sp * 3.4;
      el('path', { d: `M${x + nw - 0.7} ${y(p) - 2}V${d < 1 ? beam : y(p) - sp * 3.5}`, stroke: 'currentColor', 'stroke-width': 1.5 }, g);
      el('path', { class: 'tick', d: `M${x - sp * 0.1} ${top + 7.1 * sp}l${sp * 0.45} ${sp * 0.55}l${sp * 0.95} ${-sp * 1.5}` }, g);
      if (d < 1 && b % 2 === 0) el('path', { d: `M${x + nw - 1.4} ${beam}H${X(b + 1.5) + nw}v${sp * 0.5}H${x + nw - 1.4}z`, fill: 'currentColor' }, staff);
      g.dataset.x = x + nw / 2;
    });
    paint();
  };
  const notes = () => staff.querySelectorAll('.n');
  const paint = () => {
    notes().forEach((n, i) => { n.classList.toggle('done', i < at); n.classList.toggle('next', i === at && !playing); });
    keys.querySelectorAll('.next').forEach((k) => k.classList.remove('next'));
    if (at < tune.length && !playing) keyEl(tune[at][0])?.classList.add('next');
  };
  const LINES = () => (tune.length === 6 ? { 3: 'Again: E, D, C.', 6: 'Two bars of Hot Cross Buns. The rest is in lesson five.' }
    : { 3: 'Again: E, D, C.', 6: 'Now C four times, then D.', 14: 'And home: E, D, C.', 17: slips ? `That is Hot Cross Buns, with ${slips} ${slips === 1 ? 'slip' : 'slips'}. There are 80 more pieces.` : 'That is Hot Cross Buns, clean. There are 80 more pieces.' });
  const judge = (m) => {
    if (playing) return 'down';
    if (at >= tune.length) { at = 0; slips = 0; paint(); }
    if (m === tune[at][0]) { at++; const l = LINES()[at]; if (l) say.textContent = l; paint(); return 'good'; }
    slips++;
    const n = notes()[at], t = el('text', { class: 'miss', x: +n.dataset.x, y: 20, 'text-anchor': 'middle' }, staff); t.textContent = NAMES[tune[at][0]];
    setTimeout(() => t.remove(), 900);
    return 'bad';
  };

  // ---- the keyboard
  const keys = $('#keys'), WHITE = [0, 2, 4, 5, 7, 9, 11];
  const keyEl = (m) => keys.querySelector(`[data-m="${m}"]`);
  const build = () => {
    const w = innerWidth, [lo, hi] = w < 480 ? [59, 72] : w < 800 ? [55, 76] : w < 1200 ? [52, 79] : [48, 84];
    const whites = []; for (let m = lo; m <= hi; m++) if (WHITE.includes(m % 12)) whites.push(m);
    const kw = 100 / whites.length; keys.replaceChildren();
    whites.forEach((m, i) => {
      const k = document.createElement('i'); k.className = 'w'; k.dataset.m = m; k.style.cssText = `left:${i * kw}%;width:${kw}%`; k.textContent = 'C D EF G A B'[m % 12]; keys.append(k);
      if (i < whites.length - 1 && ![4, 11].includes(m % 12)) { const b = document.createElement('i'); b.className = 'b'; b.dataset.m = m + 1; b.style.cssText = `left:${(i + 1) * kw - kw * 0.29}%;width:${kw * 0.58}%`; keys.append(b); }
    });
  };
  const down = async (m, vel) => {
    const k = keyEl(m); loadPiano().then(() => strike(m, vel)).catch(() => {});
    const r = judge(m); k?.classList.add('down'); if (r !== 'down') k?.classList.add(r);
  };
  const up = (m) => { keyEl(m)?.classList.remove('down', 'good', 'bad'); if (bank) damp(m); };
  const held = new Map();
  const hit = (e) => { const k = document.elementFromPoint(e.clientX, e.clientY)?.closest('#keys [data-m]'); return k ? +k.dataset.m : null; };
  keys.addEventListener('pointerdown', (e) => { e.preventDefault(); const m = hit(e); if (m === null) return; keys.setPointerCapture(e.pointerId); held.set(e.pointerId, m); down(m, 0.85); });
  keys.addEventListener('pointermove', (e) => { if (!held.has(e.pointerId)) return; const m = hit(e), was = held.get(e.pointerId); if (m === null || m === was) return; up(was); held.set(e.pointerId, m); down(m, 0.7); });
  for (const t of ['pointerup', 'pointercancel']) keys.addEventListener(t, (e) => { if (held.has(e.pointerId)) { up(held.get(e.pointerId)); held.delete(e.pointerId); } });
  const ROW = { KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64, KeyF: 65, KeyT: 66, KeyG: 67, KeyY: 68, KeyH: 69, KeyU: 70, KeyJ: 71, KeyK: 72 };
  let inView = true; new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { threshold: 0.3 }).observe(keys);
  addEventListener('keydown', (e) => { const m = ROW[e.code]; if (!m || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !inView) return; down(m, 0.85); });
  addEventListener('keyup', (e) => { const m = ROW[e.code]; if (m) up(m); });

  // ---- hear it, at the lesson's tempo
  $('#hear').addEventListener('click', async () => {
    if (playing) return stop();
    await loadPiano(); await ctx.resume();
    const id = (playing = Date.now()), beat = 60 / 96, t0 = ctx.currentTime + 0.12; at = 0; slips = 0; paint(); $('#hear').textContent = 'Stop'; say.textContent = 'Hot Cross Buns.';
    for (const [m, b, d] of tune) {
      setTimeout(() => { if (playing !== id) return; at++; strike(m, 0.8); paint(); keyEl(m)?.classList.add('good'); setTimeout(() => up(m), d * beat * 900); }, (t0 - ctx.currentTime + b * beat) * 1000);
    }
    setTimeout(() => { if (playing === id) stop(); }, (tune.at(-1)[1] + 2.4) * beat * 1000);
  });
  const stop = () => { playing = 0; at = 0; $('#hear').textContent = 'Hear it'; say.textContent = 'Your turn: E, D, C.'; paint(); };

  // ---- a real keyboard, if there is one
  const midi = $('#midi');
  if (!navigator.requestMIDIAccess) midi.remove();
  else midi.addEventListener('click', async () => {
    try {
      const a = await navigator.requestMIDIAccess(); loadPiano();
      const wire = () => { const n = [...a.inputs.values()]; for (const i of n) i.onmidimessage = ({ data: [s, m, v] }) => { if ((s & 0xf0) === 0x90 && v) down(m, 0.25 + v / 160); else if ((s & 0xf0) === 0x80 || (s & 0xf0) === 0x90) up(m); }; midi.textContent = n.length ? n[0].name : 'No MIDI keyboard found'; midi.setAttribute('aria-pressed', n.length > 0); };
      wire(); a.onstatechange = wire;
    } catch { midi.textContent = 'MIDI was not allowed'; }
  });

  build(); document.fonts.load('40px Bravura').finally(engrave);
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { build(); engrave(); }, 120); });
  (window.requestIdleCallback ?? ((f) => setTimeout(f, 1500)))(() => loadPiano().catch(() => {}));

  // ---- the course as a table of contents
  const { lessons, pieces } = window.CADENZA, parts = [...new Set(lessons.map((l) => l.part))], box = $('#contents');
  for (const p of parts) {
    const s = document.createElement('section'), h = document.createElement('h3'), o = document.createElement('ol'); h.textContent = p;
    lessons.forEach((l, i) => { if (l.part !== p) return; const li = document.createElement('li'), t = document.createElement('span'); li.value = i + 1; li.setAttribute('value', i + 1); li.title = l.blurb; t.textContent = l.title; li.append(t); o.append(li); });
    s.append(h, o); box.append(s);
  }

  // ---- the catalogue, one level at a time
  const LEVEL = ['Beginner', 'Early', 'Intermediate', 'Advanced', 'Concert'], tabs = $('#levels'), works = $('#works');
  const show = (n) => {
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-selected', i + 1 === n));
    works.replaceChildren(...pieces.filter((p) => p.stars === n).map((p) => {
      const li = document.createElement('li'), mk = (c, t) => { const e = document.createElement('span'); e.className = c; e.textContent = t; return e; };
      const img = new Image(560, 132); img.loading = 'lazy'; img.src = `incipits/${p.id}.webp`; img.alt = `The opening of ${p.title}, engraved`;
      li.append(mk('t', p.title), mk('m', `${Math.floor(p.dur / 60)}:${String(p.dur % 60).padStart(2, '0')}`), mk('c', `${p.composer} · ${p.key}`), img); return li;
    }));
  };
  LEVEL.forEach((name, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab');
    b.innerHTML = `${'◆'.repeat(i + 1)} <span>${pieces.filter((p) => p.stars === i + 1).length} pieces</span>`; b.setAttribute('aria-label', `Level ${i + 1}, ${name}`); b.onclick = () => show(i + 1); tabs.append(b);
  });
  show(1);
})();
