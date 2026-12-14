import { DEFAULT_SETTINGS, RANGE_PRESETS, settings } from '../core/settings';
import type { InputHub } from './hub';

type Range = [number, number];

function valid(value: unknown): value is Range {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isInteger)
    && value[0] >= 0 && value[1] <= 127 && value[1] - value[0] >= 23;
}

function automatic(hub: InputHub): Range {
  const { activeInputId, devices } = hub.status.get();
  const device = devices.find(d => d.id === activeInputId);
  // MIDI has no key count field. Avoid matching model numbers such as P-125 or a USB port number.
  const count = device?.name.match(/(?:^|\s)(25|37|49|61|76|88)(?=\s|$|-?keys?\b)/i)?.[1];
  const match = RANGE_PRESETS.find(p => p.hi - p.lo + 1 === Number(count));
  return match ? [match.lo, match.hi] : [DEFAULT_SETTINGS.lowNote, DEFAULT_SETTINGS.highNote];
}

/** Called on a menu, never while the current score is fitted to the old range. */
export function selectRange(hub: InputHub, range: Range | null): void {
  const id = hub.status.get().activeInputId;
  if (range && !valid(range)) return;
  const keyboardRanges = { ...settings.get().keyboardRanges };
  if (id && range) keyboardRanges[id] = range;
  else if (id) {
    delete keyboardRanges[id];
    hub.resetSeen();
  }
  const [lowNote, highNote] = range ?? automatic(hub);
  settings.set({ lowNote, highNote, keyboardRanges });
}

export function followKeyboard(hub: InputHub, canResize: () => boolean) {
  const sync = () => {
    const { activeInputId: id, seenLo, seenHi } = hub.status.get();
    if (!id || !canResize()) return;
    const s = settings.get();
    const saved = s.keyboardRanges?.[id];
    // Remember an identified full-size piano even if its port only reports a generic USB name.
    if (!valid(saved) && seenLo === 21 && seenHi === 108) {
      selectRange(hub, [21, 108]);
      return;
    }
    const range = valid(saved) ? saved : automatic(hub);
    if (range[0] !== s.lowNote || range[1] !== s.highNote) {
      settings.set({ lowNote: range[0], highNote: range[1] });
    }
  };
  hub.status.subscribe(sync);
  return sync;
}
