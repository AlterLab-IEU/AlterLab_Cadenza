// A clock the film turns by hand: performance.now, Date, timers, requestAnimationFrame, the audio clock and every CSS
// animation stand still until __step(ms). Installed before the app loads; runs on real time until __freeze().
(() => {
  const real = { now: performance.now.bind(performance), raf: window.requestAnimationFrame.bind(window), caf: window.cancelAnimationFrame.bind(window), st: window.setTimeout.bind(window), ct: window.clearTimeout.bind(window), si: window.setInterval.bind(window), ci: window.clearInterval.bind(window), date: Date.now.bind(Date) };
  let frozen = false, v = 0, base = 0, dbase = 0, id = 1e6;
  let rafs = new Map(); const timers = new Map(); const ctxs = new WeakMap();
  const now = () => (frozen ? v : real.now());
  performance.now = now;
  Date.now = () => (frozen ? Math.round(dbase + (v - base)) : real.date());
  // live rAF callbacks go through one table, so freezing never loses a loop
  window.requestAnimationFrame = (cb) => { const k = ++id; rafs.set(k, cb); if (!frozen) real.raf(() => { if (frozen) return; const f = rafs.get(k); if (f) { rafs.delete(k); f(now()); } }); return k; };
  window.cancelAnimationFrame = (k) => { rafs.delete(k); };
  const arm = (k) => { const t = timers.get(k); t.real = real.st(() => { if (frozen || !timers.has(k)) return; if (t.every) { t.due = now() + t.every; arm(k); } else timers.delete(k); t.fn(...t.args); }, Math.max(0, t.due - now())); };
  const add = (fn, ms, every, args) => { if (typeof fn !== 'function') return 0; const k = ++id; timers.set(k, { fn, args, due: now() + (ms || 0), every: every ? Math.max(1, ms || 1) : 0 }); if (!frozen) arm(k); return k; };
  window.setTimeout = (fn, ms, ...a) => add(fn, ms, false, a);
  window.setInterval = (fn, ms, ...a) => add(fn, ms, true, a);
  window.clearTimeout = window.clearInterval = (k) => { const t = timers.get(k); if (t) { real.ct(t.real); timers.delete(k); } else if (k) real.ct(k); };
  const P = BaseAudioContext.prototype, ctGet = Object.getOwnPropertyDescriptor(P, 'currentTime').get;
  const off = (c) => { if (!ctxs.has(c)) ctxs.set(c, ctGet.call(c) - now() / 1000); return ctxs.get(c); };
  Object.defineProperty(P, 'currentTime', { get() { return frozen && this instanceof AudioContext ? v / 1000 + off(this) : ctGet.call(this); } });
  const ots = AudioContext.prototype.getOutputTimestamp;
  AudioContext.prototype.getOutputTimestamp = function () { return frozen ? { contextTime: v / 1000 + off(this), performanceTime: v } : ots.call(this); };
  const held = new WeakSet();
  const css = (dt) => { for (const a of document.getAnimations()) { if (!held.has(a)) { held.add(a); try { a.pause(); if (a.currentTime == null) a.currentTime = 0; } catch { continue; } } else { const t = (a.currentTime ?? 0) + dt; const e = a.effect && a.effect.getComputedTiming().endTime; if (e !== undefined && e !== Infinity && t >= e) { try { a.finish(); } catch {} } else a.currentTime = t; } } };
  window.__freeze = () => { if (frozen) return; v = base = real.now(); dbase = real.date(); frozen = true; for (const t of timers.values()) real.ct(t.real); css(0); };
  window.__now = now;
  window.__hooks = [];
  const wait = (ms) => new Promise((r) => real.st(r, ms));
  window.__step = async (ms, sub = 4) => {
    const end = v + ms;
    for (let i = 0; i < sub; i++) {
      v = i === sub - 1 ? end : v + ms / sub;
      for (const h of window.__hooks) h(v);
      for (let g = 0; g < 50; g++) { let k0 = 0, t0 = null; for (const [k, t] of timers) if (t.due <= v && (!t0 || t.due < t0.due)) { k0 = k; t0 = t; } if (!t0) break; if (t0.every) t0.due += Math.max(t0.every, 1); else timers.delete(k0); t0.fn(...t0.args); }
    }
    const list = [...rafs]; rafs = new Map(); for (const [, f] of list) f(v);
    await wait(0); css(ms); await wait(0);
  };
  window.__settle = () => new Promise((r) => real.raf(() => real.raf(r)));
})();
