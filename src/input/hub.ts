// Input: Web MIDI (hot-plug aware), the computer keyboard as a fallback instrument, and MIDI-learn bindings for the
// controller's pads, faders and knobs.

import { createStore } from '../core/store';
import { settings, type ActionId, type Binding } from '../core/settings';

export interface NoteEvent {
  midi: number;
  vel: number;
  on: boolean;
  /** performance.now() domain, ms. */
  perf: number;
  source: 'midi' | 'keys';
}

export interface DeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface InputStatus {
  supported: boolean;
  permission: 'unknown' | 'granted' | 'denied' | 'unsupported';
  devices: DeviceInfo[];
  lastNote: number | null;
  lastVel: number;
  lastDevice: string;
  activeInputId: string | null;
  seenLo: number | null;
  seenHi: number | null;
  learning: ActionId | null;
  sustain: boolean;
  octaveShift: number;
}

type NoteFn = (e: NoteEvent) => void;
type PedalFn = (down: boolean, perf: number) => void;
type ActionFn = (a: ActionId, value: number) => void;
type PadFn = (pad: number, vel: number, perf: number) => void;
type LostFn = (name: string) => void;

const KEYMAP: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17, BracketRight: 18,
};

export class InputHub {
  readonly status = createStore<InputStatus>({
    supported: typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator,
    permission: 'unknown',
    devices: [],
    lastNote: null,
    lastVel: 0,
    lastDevice: '',
    activeInputId: null,
    seenLo: null,
    seenHi: null,
    learning: null,
    sustain: false,
    octaveShift: 0,
  });
  /** Keys currently held, with their velocity. */
  readonly held = new Map<number, number>();
  private access: MIDIAccess | null = null;
  private noteFns = new Set<NoteFn>();
  private pedalFns = new Set<PedalFn>();
  private actionFns = new Set<ActionFn>();
  private padFns = new Set<PadFn>();
  private lostFns = new Set<LostFn>();
  /**
   * Whether Tab is the computer keyboard's sustain pedal. Off on menus and cards, where Tab has to move the focus
   * (keyboard access); the game turns it on while a piece, a jam or a training game is being played.
   */
  tabPedal = false;
  private tabDown = false;
  /** Computer keys held, with the pitch each one started (so an octave shift mid-note releases the right key). */
  private keysDown = new Map<string, number>();
  keyboardEnabled = true;

  onNote(fn: NoteFn): () => void {
    this.noteFns.add(fn);
    return () => this.noteFns.delete(fn);
  }
  onPedal(fn: PedalFn): () => void {
    this.pedalFns.add(fn);
    return () => this.pedalFns.delete(fn);
  }
  onAction(fn: ActionFn): () => void {
    this.actionFns.add(fn);
    return () => this.actionFns.delete(fn);
  }
  onPad(fn: PadFn): () => void {
    this.padFns.add(fn);
    return () => this.padFns.delete(fn);
  }
  /** A MIDI input that was connected has gone (unplugged, powered off). */
  onDeviceLost(fn: LostFn): () => void {
    this.lostFns.add(fn);
    return () => this.lostFns.delete(fn);
  }

  async initMidi(): Promise<void> {
    if (!this.status.get().supported) {
      this.status.set({ permission: 'unsupported' });
      return;
    }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this.status.set({ permission: 'granted' });
      this.access.onstatechange = () => this.attach();
      this.attach();
    } catch {
      this.status.set({ permission: 'denied' });
    }
  }

  private connected = new Map<string, string>();

  private attach(): void {
    if (!this.access) return;
    const want = settings.get().midiInput;
    const devices: DeviceInfo[] = [];
    // A keyboard unplugged mid-chord never sends its note-offs, or its pedal-up: release everything it was holding.
    const now = new Map<string, string>();
    this.access.inputs.forEach((input) => {
      if (input.state === 'connected') now.set(input.id, input.name ?? 'MIDI input');
    });
    for (const [id, name] of this.connected) {
      if (now.has(id) || (want !== 'all' && id !== want)) continue;
      this.allNotesOff(performance.now());
      this.setPedal(false, performance.now());
      this.lostFns.forEach((f) => f(name));
    }
    this.connected = now;
    this.access.inputs.forEach((input) => {
      if (now.has(input.id)) devices.push({ id: input.id, name: input.name ?? 'MIDI input', manufacturer: input.manufacturer ?? '', state: input.state });
      const use = now.has(input.id) && (want === 'all' || want === input.id);
      input.onmidimessage = use ? (e: MIDIMessageEvent) => this.handleMidi(e, input.id, input.name ?? '') : null;
    });
    const previous = this.status.get().activeInputId;
    const id = want !== 'all' ? (now.has(want) ? want : null)
      : previous && now.has(previous) ? previous : devices.length === 1 ? devices[0].id : null;
    this.status.set({ devices, activeInputId: id, ...(previous !== id ? { seenLo: null, seenHi: null } : {}) });
  }

  reattach(): void {
    this.allNotesOff(performance.now());
    this.setPedal(false, performance.now());
    this.attach();
  }

  resetSeen(): void {
    this.status.set({ seenLo: null, seenHi: null });
  }

  private handleMidi(e: MIDIMessageEvent, id: string, device: string): void {
    const d = e.data;
    if (!d || d.length < 1) return;
    const status = d[0] & 0xf0;
    const ch = d[0] & 0x0f;
    const perf = e.timeStamp || performance.now();
    const s = settings.get();
    if (status === 0x90 || status === 0x80) {
      const n = d[1];
      const vel = status === 0x90 ? d[2] : 0;
      if (this.matchBinding('note', ch, n, vel)) return;
      if (s.padsOnChannel10 && ch === 9) {
        if (vel > 0) this.padFns.forEach((f) => f(n, vel, perf));
        return;
      }
      // Only actual piano input can measure a keyboard. Keep pads, on-screen keys and other ports separate.
      if (vel > 0) {
        const st = this.status.get();
        const same = st.activeInputId === id;
        this.status.set({
          activeInputId: id,
          seenLo: same && st.seenLo !== null ? Math.min(n, st.seenLo) : n,
          seenHi: same && st.seenHi !== null ? Math.max(n, st.seenHi) : n,
        });
      }
      this.emitNote(n, vel, perf, 'midi', device);
    } else if (status === 0xb0) {
      const cc = d[1];
      const v = d[2];
      if (this.matchBinding('cc', ch, cc, v)) return;
      if (cc === 64) this.setPedal(v >= 64, perf);
      // All Notes Off (123), All Sound Off (120) and Reset All Controllers (121, which lifts the pedal).
      if (cc === 123 || cc === 120) this.allNotesOff(perf);
      if (cc === 121) this.setPedal(false, perf);
    }
  }

  private matchBinding(kind: Binding['kind'], ch: number, num: number, value: number): boolean {
    const st = this.status.get();
    if (st.learning) {
      if (kind === 'note' && value === 0) return true;
      const b: Binding = { kind, channel: ch, number: num };
      settings.set((s) => ({ bindings: { ...s.bindings, [st.learning as ActionId]: b } }));
      this.status.set({ learning: null });
      return true;
    }
    const binds = settings.get().bindings;
    for (const key of Object.keys(binds) as ActionId[]) {
      const b = binds[key];
      if (!b || b.kind !== kind || b.number !== num || b.channel !== ch) continue;
      if (kind === 'note' && value === 0) return true;
      this.actionFns.forEach((f) => f(key, value / 127));
      return true;
    }
    return false;
  }

  learn(action: ActionId | null): void {
    this.status.set({ learning: action });
  }

  private setPedal(down: boolean, perf: number): void {
    if (this.status.get().sustain === down) return;
    this.status.set({ sustain: down });
    this.pedalFns.forEach((f) => f(down, perf));
  }

  private allNotesOff(perf: number): void {
    for (const m of [...this.held.keys()]) this.emitNote(m, 0, perf, 'midi', '');
  }

  emitNote(midi: number, vel: number, perf: number, source: 'midi' | 'keys', device = ''): void {
    const on = vel > 0;
    if (on) this.held.set(midi, vel);
    else if (!this.held.has(midi)) return;
    else this.held.delete(midi);
    if (on) {
      const st = this.status.get();
      this.status.set({
        lastNote: midi,
        lastVel: vel,
        lastDevice: device || (source === 'keys' ? 'Computer keyboard' : st.lastDevice),
      });
    }
    const ev: NoteEvent = { midi, vel, on, perf, source };
    this.noteFns.forEach((f) => f(ev));
  }

  /** Computer keyboard: A row = white keys from C4, Q row = black keys; Z / X shift octaves; Shift = loud, Alt (Option) = soft. */
  attachKeyboard(target: Window): void {
    target.addEventListener('keydown', (e) => {
      // macOS sends no key-up for a key let go while Command is down: without this the note would hang
      if (e.key === 'Meta') this.letGo();
      if (!this.keyboardEnabled || e.repeat || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyZ' || e.code === 'KeyX') {
        const st = this.status.get();
        this.status.set({ octaveShift: Math.max(-3, Math.min(3, st.octaveShift + (e.code === 'KeyZ' ? -1 : 1))) });
        return;
      }
      if (e.code === 'Tab') {
        if (!this.tabPedal) return;
        e.preventDefault();
        this.tabDown = true;
        this.setPedal(true, e.timeStamp);
        return;
      }
      const off = KEYMAP[e.code];
      if (off === undefined) return;
      e.preventDefault();
      const midi = 60 + off + 12 * this.status.get().octaveShift;
      this.keysDown.set(e.code, midi);
      // Plain keys play mf; hold Shift for f and Alt for p.
      this.emitNote(midi, e.shiftKey ? 110 : e.altKey ? 45 : 80, e.timeStamp, 'keys');
    });
    target.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') {
        if (this.tabDown) {
          this.tabDown = false;
          this.setPedal(false, e.timeStamp);
        }
        return;
      }
      const midi = this.keysDown.get(e.code);
      if (midi === undefined) return;
      this.keysDown.delete(e.code);
      this.emitNote(midi, 0, e.timeStamp, 'keys');
    });
    target.addEventListener('blur', () => this.letGo());
  }

  /** Release every note and the pedal held on the computer keyboard. */
  private letGo(): void {
    for (const midi of this.keysDown.values()) this.emitNote(midi, 0, performance.now(), 'keys');
    this.keysDown.clear();
    if (this.tabDown) {
      this.tabDown = false;
      this.setPedal(false, performance.now());
    }
  }
}
