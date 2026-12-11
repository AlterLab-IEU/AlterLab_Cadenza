// Cadenza promo: film the real app, take by take, on the RTX 5090 (headless Chrome on the GPU).
// node film/capture.mjs <url> <out dir> <playwright-core index.mjs URL> <chrome.exe> [take,take,...]
//
// Every take is a CDP screencast (JPEG, 2880x1620 = 1920x1080 at 1.5x) with each frame's wall time. Song takes also
// carry the song clock in the picture: a 26-cell code bar at the bottom left, written in the same animation frame
// that draws the highway, so the compositor reads the exact song time of every frame from its pixels.
// The soundtrack is rendered offline by the app itself (?render=song), sample-accurate on the same song clock.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';

const [url, out, pwUrl, chrome, onlyArg] = process.argv.slice(2);
const only = onlyArg ? onlyArg.split(',') : null;
const want = (n) => !only || only.includes(n);
const { chromium } = await import(pwUrl);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the launch film's performance: the Rachmaninoff prelude as the film plays it (a hidden song in the app)
const FILM_SONG = 'rach-prelude-film';
const log = { takes: {}, errors: [], checks: {} };

const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: process.env.FILM_ARGS ? process.env.FILM_ARGS.split(' ') : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--force-device-scale-factor=1.5'],
});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.5 });
const page = await context.newPage();
page.on('pageerror', (e) => log.errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) log.errors.push(m.text()); });
await page.goto(`${url}?render=song`);
await page.waitForFunction(() => !!window.cadenza && !!window.cadenzaRenderSong, null, { timeout: 60000 });

// ---------------------------------------------------------------- soundtrack: the app renders Opening Night offline
if (want('audio')) {
  const t0 = Date.now();
  const r = await page.evaluate(() => window.cadenzaRenderSong('opening-night', 3));
  mkdirSync(`${out}/audio`, { recursive: true });
  writeFileSync(`${out}/audio/opening-night.wav`, Buffer.from(r.wav, 'base64'));
  log.audio = { seconds: r.seconds, notes: r.notes, bars: r.bars, peak: r.peak, renderMs: Date.now() - t0 };
  console.log('audio', JSON.stringify(log.audio));
}

await page.getByRole('button', { name: /Lift the fallboard|Open the score|Begin/ }).click();
await sleep(3500);

// ---------------------------------------------------------------- in-page film rig: code bar + bots
await page.evaluate(() => {
  const bar = document.createElement('div');
  bar.id = 'film-code';
  bar.style.cssText = 'position:fixed;left:0;bottom:0;height:6px;width:208px;display:none;z-index:2147483647;pointer-events:none';
  const cells = [];
  for (let i = 0; i < 26; i++) {
    const c = document.createElement('span');
    c.style.cssText = `position:absolute;left:${i * 8}px;top:0;width:8px;height:6px;background:#000`;
    bar.appendChild(c);
    cells.push(c);
  }
  document.body.appendChild(bar);
  // cell 0 white, 1 black, 2..23 the value MSB first, 24 even parity, 25 white
  const setCode = (s) => {
    const v = Math.max(0, Math.min((1 << 22) - 1, Math.round((s + 10) * 1000)));
    let ones = 0;
    for (let b = 0; b < 22; b++) {
      const on = (v >> (21 - b)) & 1;
      ones += on;
      cells[2 + b].style.background = on ? '#fff' : '#000';
    }
    cells[0].style.background = '#fff';
    cells[1].style.background = '#000';
    cells[24].style.background = ones % 2 ? '#fff' : '#000';
    cells[25].style.background = '#fff';
  };
  const g = window.cadenza.game;
  const F = (window.__film = { bot: null, coded: false, setCode, fired: new Set(), seen: new WeakMap(), answered: new WeakSet(), lastTap: 0 });
  F.reset = () => { F.fired = new Set(); F.seen = new WeakMap(); F.answered = new WeakSet(); F.lastTap = 0; };
  const tap = (m, vel, perf, hold) => {
    g.input.emitNote(m, vel, perf, 'keys');
    setTimeout(() => g.input.emitNote(m, 0, performance.now(), 'keys'), hold);
  };
  F.tap = tap;
  const rnd = (() => { let x = 12345; return () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); })();
  // Learn: hit every pending note at its written time (the event carries the exact moment, a few ms either side).
  const learn = (c) => {
    if (F.coded && !c.__filmPatched) {
      const orig = c.draw;
      c.draw = function (s, now) { setCode(s); return orig.call(this, s, now); };
      c.__filmPatched = true;
    }
    if (c.finished || c.paused) return;
    const now = performance.now();
    const heard = c.songHeard(now);
    for (let i = c.__botIdx ?? 0; i < c.notes.length; i++) {
      const n = c.notes[i];
      if (n.t > heard + 0.002) break;
      c.__botIdx = i;
      if (F.fired.has(i) || c.st[i] !== 0) continue;
      F.fired.add(i);
      const jitter = (rnd() - 0.5) * 0.016;
      const perf = now - (heard - n.t - jitter) * 1000;
      tap(n.midi, Math.max(30, Math.min(120, n.vel)), perf, Math.max(60, n.dur * 1000 * 0.92));
    }
  };
  // the games are filmed at close range: a crystal or a slab is answered once it is near the keys
  const hunt = (c) => {
    for (const t of c.targets) {
      if (!F.seen.has(t)) F.seen.set(t, -15 - rnd() * 5);
      if (t.z >= F.seen.get(t) && !t.__shot) { t.__shot = true; tap(t.midi, 90, performance.now(), 140); }
    }
  };
  const siege = (c) => {
    const now = performance.now();
    for (const s of c.slabs) {
      if (!F.seen.has(s)) F.seen.set(s, -24 - rnd() * 6);
      if (s.z >= F.seen.get(s) && !s.__shot) {
        s.__shot = true;
        const ms = s.chord.tones.map((p) => 60 + p);
        for (const m of ms) g.input.emitNote(m, 92, now, 'keys');
        setTimeout(() => { for (const m of ms) g.input.emitNote(m, 0, performance.now(), 'keys'); }, 380);
        break;
      }
    }
  };
  const updraft = (c) => {
    const now = performance.now();
    if (now - F.lastTap < 260) return;
    const next = c.gates.filter((x) => !x.done).sort((a, b) => b.z - a.z)[0];
    const y = next ? next.y : 3.5;
    const vel = Math.max(8, Math.min(127, Math.round(((y - 1) / 8.5) * 127)));
    F.lastTap = now;
    tap(64 + Math.round(rnd() * 7), vel, now, 160);
  };
  const echo = (c) => {
    if (c.phase !== 'echo' || F.answered.has(c.phrase)) return;
    F.answered.add(c.phrase);
    const notes = c.phrase.slice();
    notes.forEach((m, k) => setTimeout(() => tap(m, 84, performance.now(), 200), 380 + k * 330));
  };
  const session = (c) => {
    const call = c.call;
    if (!call) return;
    const heard = g.eng.heardAt(performance.now());
    if (heard < call.answerAt - 0.05) return;
    if (!F.answered.has(call)) {
      F.answered.add(call);
      const now = performance.now();
      call.notes.forEach((n, k) => {
        const at = call.answerAt + n.beat * c.beatSec;
        const perf = now + (at - heard) * 1000;
        const m = k === call.notes.length - 1 ? n.midi : n.midi + (k % 3 === 1 ? 2 : 0);
        setTimeout(() => tap(m, 78 + (k % 2) * 14, perf, Math.max(90, n.dur * c.beatSec * 900)), Math.max(0, perf - now - 4));
      });
    }
  };
  const loop = () => {
    try {
      const c = g.controller;
      if (F.bot && c) {
        if (c.kind === 'learn') learn(c);
        else if (c.kind === 'session') session(c);
        else if (c.kind === 'arcade') {
          const id = window.cadenza.app.get().arcade;
          if (id === 'notehunt') hunt(c);
          else if (id === 'chordsiege') siege(c);
          else if (id === 'updraft') updraft(c);
          else if (id === 'echo') echo(c);
        }
      }
    } catch (e) {
      if (!F.err) { F.err = String(e); console.error('film bot: ' + F.err); }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});

// ---------------------------------------------------------------- recorder
const cdp = await context.newCDPSession(page);
async function rec(name, body) {
  const dir = `${out}/takes/${name}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(`${dir}/frames`, { recursive: true });
  const frames = [];
  const events = [];
  const onFrame = (ev) => {
    const file = `${String(frames.length).padStart(5, '0')}.jpg`;
    frames.push({ file, wall: ev.metadata.timestamp });
    writeFileSync(`${dir}/frames/${file}`, Buffer.from(ev.data, 'base64'));
    cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
  };
  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 2880, maxHeight: 1620, everyNthFrame: 1 });
  const mark = (label, extra) => events.push({ label, wall: Date.now() / 1000, ...(extra ?? {}) });
  const t0 = Date.now();
  try {
    await body(mark);
  } catch (e) {
    log.errors.push(`${name}: ${String(e).slice(0, 300)}`);
  }
  await cdp.send('Page.stopScreencast');
  await sleep(300);
  cdp.off('Page.screencastFrame', onFrame);
  const secs = (Date.now() - t0) / 1000;
  writeFileSync(`${dir}/take.json`, JSON.stringify({ name, frames, events }));
  log.takes[name] = { frames: frames.length, seconds: Math.round(secs * 10) / 10, fps: Math.round((frames.length / secs) * 10) / 10, events: events.length };
  console.log('take', name, JSON.stringify(log.takes[name]));
}
// flags only: Sets do not survive evaluate's serialisation, so they are rebuilt in the page by reset()
const film = (o, reset = false) => page.evaluate(([o, reset]) => { Object.assign(window.__film, o); if (reset) window.__film.reset(); }, [o, reset]);
const go = (s) => page.evaluate((s) => window.cadenza.game.go(s), s);

async function playTake(name, mode, songId = FILM_SONG) {
  await rec(name, async (mark) => {
    await film({ bot: true, coded: true }, true);
    await page.evaluate(() => { document.getElementById('film-code').style.display = 'block'; });
    await page.evaluate(([mode, id]) => {
      const g = window.cadenza.game;
      const song = window.cadenza.app.get().songs.find((s) => s.id === id);
      g.playSong({ song, hands: 'both', mode, fixedPct: mode === 'dd' ? 0 : 1, speed: 1, loop: null, accelerator: false, levelUpInLoop: true, metronome: false });
    }, [mode, songId]);
    mark('start');
    const t0 = Date.now();
    while (Date.now() - t0 < 140000) {
      const scr = await page.evaluate(() => window.cadenza.app.get().screen);
      if (scr === 'results') break;
      await sleep(250);
    }
    mark('results');
    await page.evaluate(() => { document.getElementById('film-code').style.display = 'none'; });
    await sleep(6500);
    mark('end');
  });
  await film({ bot: false, coded: false });
  log.checks[name] = await page.evaluate(() => {
    const r = window.cadenza.app.get().results;
    return r ? { score: r.score, accuracy: r.accuracy, mastery: r.mastery, bestStreak: r.bestStreak, levelUps: r.levelUps, counts: r.counts } : null;
  });
}

// ---------------------------------------------------------------- takes
if (want('songs')) {
  await go('songs'); await sleep(1200);
  await rec('songs', async (mark) => {
    const pick = (title) => page.evaluate((title) => {
      const row = [...document.querySelectorAll('.song-row')].find((r) => r.textContent.includes(title));
      if (row) { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.click(); }
      return !!row;
    }, title);
    await pick('Prelude in C-sharp minor'); await sleep(400);
    mark('song:rach');
    await sleep(3600);
    const box = page.getByRole('searchbox');
    await box.click();
    mark('search');
    await page.keyboard.type('chopin', { delay: 150 });
    await sleep(1000);
    await pick('Nocturne in E-flat'); await sleep(300);
    mark('song:nocturne');
    await sleep(2800);
    await box.fill(''); await sleep(200);
    await page.getByRole('button', { name: 'Jazz & ragtime' }).click(); await sleep(300);
    mark('filter:jazz');
    await sleep(1200);
    await pick('Maple Leaf Rag'); await sleep(300);
    mark('song:maple');
    await sleep(2400);
    await page.getByRole('button', { name: 'All', exact: true }).click(); await sleep(400);
    for (const [t, id] of [['Gymnopédie No. 1', 'satie'], ['Minuet in G', 'minuet'], ['Invention No. 1', 'invention'], ['Für Elise', 'elise'], ['Prelude in C-sharp minor', 'rach2']]) {
      await pick(t); await sleep(250);
      mark(`song:${id}`);
      await sleep(1250);
    }
  });
}

if (want('play_dd')) await playTake('play_dd', 'dd');
if (want('play_full')) await playTake('play_full', 'fixed');

if (want('lessons')) {
  await go('lessons'); await sleep(1500);
  await rec('lessons', async (mark) => {
    mark('contents');
    await page.mouse.wheel(0, 0);
    await sleep(3000);
    const steps = [['keyboard', 1], ['alphabet', 2], ['staff', 2], ['staff', 4], ['scales', 1], ['chords', 1], ['dynamics', 0], ['values', 1],
      ['piece-gymnopedie', 0], ['piece-gymnopedie', 1], ['piece-k545', 1], ['piece-fur-elise', 2], ['improv-first-solo', 0], ['improv-first-solo', 2], ['improv-blues', 3]];
    for (const [id, step] of steps) {
      await page.evaluate(([id, step]) => window.cadenza.game.startLesson(id, step), [id, step]);
      await sleep(500);
      mark(`lesson:${id}:${step}`);
      const res = await page.evaluate(async () => {
        const g = window.cadenza.game; const c = g.lesson(); const t = c?.task;
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const tap = async (m, vel = 80, hold = 150) => { g.input.emitNote(m, vel, performance.now(), 'keys'); await sleep(hold); g.input.emitNote(m, 0, performance.now(), 'keys'); await sleep(140); };
        await sleep(700);
        if (!t) { await sleep(1800); return 'read'; }
        if (t.kind === 'pcs') { let n = 0; for (let m = 57; m <= 84 && n < t.count; m++) if (t.pcs.includes(m % 12)) { await tap(m); n++; } }
        else if (t.kind === 'sequence' || t.kind === 'read') { for (const m of t.notes) await tap(m, 84, 170); }
        else if (t.kind === 'ascending') { for (let i = 0; i < t.count; i++) await tap(55 + i * 2); }
        else if (t.kind === 'chord') { const ms = t.pcs.map((p) => 60 + p); for (const m of ms) g.input.emitNote(m, 84, performance.now(), 'keys'); await sleep(500); for (const m of ms) g.input.emitNote(m, 0, performance.now(), 'keys'); }
        else if (t.kind === 'velocity') { for (let i = 0; i < t.count; i++) await tap(60 + i * 2, Math.round((t.lo + t.hi) / 2), 220); }
        else if (t.kind === 'rhythm') {
          c.startRhythm(); await sleep(30);
          const cal = (JSON.parse(localStorage.getItem('cadenza.settings.v3') || '{}').calibrationMs ?? 0) / 1000;
          for (const x of c.expected.slice()) {
            const now = performance.now();
            const perf = now + (x + cal - g.eng.heardAt(now)) * 1000;
            await sleep(Math.max(0, perf - performance.now() - 3));
            g.input.emitNote(60, 84, perf, 'keys'); await sleep(70); g.input.emitNote(60, 0, performance.now(), 'keys');
          }
          await sleep(Math.max(0, (c.rhythmEnd - g.eng.heardAt(performance.now())) * 1000) + 700);
        }
        await sleep(900);
        return `${t.kind} done=${document.querySelector('.task')?.classList.contains('done')} msg=${document.querySelector('.lesson-card footer .msg')?.textContent ?? ''}`;
      });
      log.checks[`lesson:${id}:${step}`] = res;
    }
  });
}

if (want('games')) {
  await rec('games', async (mark) => {
    await film({ bot: true }, true);
    for (const [id, opts, secs] of [['notehunt', { tier: 'staff' }, 17], ['chordsiege', { hints: true, wave: 2 }, 19], ['updraft', {}, 16],
      ['scalerunner', { root: 62, scale: 'major', hand: 'R' }, 11], ['echo', {}, 16]]) {
      await page.evaluate(({ id, opts }) => { window.__film.reset(); window.cadenza.game.startArcade(id, opts); }, { id, opts });
      mark(`game:${id}`);
      await sleep(secs * 1000);
      log.checks[`game:${id}`] = await page.evaluate(() => {
        const c = window.cadenza.game.controller;
        return c ? { score: c.score ?? null, combo: c.combo ?? null, hits: c.hits ?? c.destroyed ?? c.passed ?? c.echoes ?? null } : null;
      });
    }
    await film({ bot: false });
    await go('arcade'); await sleep(400);
    mark('menu');
    await sleep(2500);
  });
}

if (want('session')) {
  await rec('session', async (mark) => {
    await film({ bot: true }, true);
    await page.evaluate(() => window.cadenza.game.sessionFromLesson('improv-blues', { key: 9, scale: 'blues', style: 'swing', bpm: 100, trade: true, followChords: false, voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes', comp: 'none' } }, null));
    mark('session');
    const t0 = Date.now();
    while (Date.now() - t0 < 34000) {
      const tr = await page.evaluate(() => {
        const c = window.cadenza.game.controller; const call = c?.call;
        const heard = window.cadenza.game.eng.heardAt(performance.now());
        return call ? { phase: heard >= call.answerAt ? 'answer' : 'call', last: c.lastAnswer?.score ?? null } : { phase: 'none', last: c?.lastAnswer?.score ?? null };
      });
      if (!log.checks.trade) log.checks.trade = [];
      const prev = log.checks.trade[log.checks.trade.length - 1];
      if (!prev || prev.phase !== tr.phase || prev.last !== tr.last) { log.checks.trade.push(tr); mark(`trade:${tr.phase}:${tr.last}`); }
      await sleep(100);
    }
    await film({ bot: false });
  });
  await page.evaluate(() => window.cadenza.game.endSession());
}

// last, so the week holds the takes' own playing: a demo week of practice before today, then the desk
if (want('home')) {
  await page.evaluate(() => {
    const p = window.cadenza.practice;
    const cur = p.get();
    const days = { ...cur.days };
    const mins = [14, 22, 0, 31, 18, 26];
    const d0 = new Date();
    mins.forEach((m, i) => {
      const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - (6 - i));
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (m) days[k] = m * 60 + 17;
    });
    p.set({ ...cur, days, notes: cur.notes + 9400 });
  });
  await go('home'); await sleep(1800);
  await rec('home', async (mark) => { mark('home'); await sleep(8000); });
}

writeFileSync(`${out}/capture-log.json`, JSON.stringify(log, null, 1));
console.log('errors', JSON.stringify(log.errors.slice(0, 10)));
console.log('checks', JSON.stringify(log.checks));
await browser.close();
