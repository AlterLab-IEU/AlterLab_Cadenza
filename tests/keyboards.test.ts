import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputHub } from '../src/input/hub';
import { DEFAULT_SETTINGS, settings } from '../src/core/settings';
import { followKeyboard, selectRange } from '../src/input/range';

function device(id: string, name: string) {
  return { id, name, state: 'connected', onmidimessage: null as ((e: { data: number[] }) => void) | null };
}
type Device = ReturnType<typeof device>;
function press(d: Device, key: number) {
  d.onmidimessage?.({ data: [0x90, key, 80] });
  d.onmidimessage?.({ data: [0x80, key, 0] });
}
async function connect(...devices: Device[]) {
  const access = { inputs: new Map(devices.map(d => [d.id, d])), onstatechange: null as (() => void) | null };
  vi.stubGlobal('navigator', { requestMIDIAccess: async () => access });
  const hub = new InputHub();
  const state = { playing: false };
  const sync = followKeyboard(hub, () => !state.playing);
  await hub.initMidi();
  return { access, hub, state, sync };
}
const range = () => [settings.get().lowNote, settings.get().highNote];
afterEach(() => {
  settings.set(DEFAULT_SETTINGS);
});

describe('physical MIDI keyboards', () => {
  it('changes range on hot plug without rebuilding a keyboard during a song', async () => {
    const oxygen = device('oxygen', 'Oxygen 61');
    const { access, state, sync } = await connect(oxygen);
    expect(range()).toEqual([36, 96]);
    const piano = device('grand', 'Studio 88 MKII');
    state.playing = true;
    access.inputs.clear();
    access.inputs.set(piano.id, piano);
    access.onstatechange?.();
    expect(range()).toEqual([36, 96]);
    state.playing = false;
    sync();
    expect(range()).toEqual([21, 108]);
    access.inputs.clear();
    access.inputs.set(oxygen.id, oxygen);
    access.onstatechange?.();
    expect(range()).toEqual([36, 96]);
  });
  it('measures one physical port at a time and ignores computer keys and drum pads', async () => {
    const a = device('a', 'Stage Piano');
    const b = device('b', 'USB MIDI');
    const { hub } = await connect(a, b);
    hub.emitNote(21, 90, 0, 'keys');
    a.onmidimessage?.({ data: [0x99, 21, 100] });
    press(b, 21);
    press(a, 108);
    expect(range()).toEqual([36, 96]);
    expect(hub.status.get().seenLo).toBe(108);
    press(a, 21);
    expect(range()).toEqual([21, 108]);
    hub.resetSeen();
    expect(hub.status.get().seenLo).toBeNull();
  });
  it('remembers manual choices per port, including an override for an octave-shifted controller', async () => {
    const a = device('a', 'Oxygen 61');
    const b = device('b', 'USB MIDI');
    const { hub } = await connect(a, b);
    press(a, 60);
    selectRange(hub, [24, 84]);
    press(b, 60);
    selectRange(hub, [21, 108]);
    press(a, 60);
    expect(range()).toEqual([24, 84]);
    press(b, 60);
    expect(range()).toEqual([21, 108]);
    settings.set({ midiInput: 'a' });
    hub.reattach();
    expect(range()).toEqual([24, 84]);
    selectRange(hub, null);
    expect(range()).toEqual([36, 96]);
    press(b, 21);
    expect(hub.status.get().activeInputId).toBe('a');
  });

  it('recognises the measured 88-key piano after switching back from a named controller', async () => {
    const grand = device('grand', 'USB Digital Piano');
    const oxygen = device('oxy', 'Oxygen 61');
    const { access } = await connect(grand);
    press(grand, 108);
    press(grand, 21);
    expect(range()).toEqual([21, 108]);
    access.inputs.clear();
    access.inputs.set(oxygen.id, oxygen);
    access.onstatechange?.();
    expect(range()).toEqual([36, 96]);
    access.inputs.clear();
    access.inputs.set(grand.id, grand);
    access.onstatechange?.();
    expect(range()).toEqual([21, 108]);
  });

  it('keeps the active piano sounding when an unused input disconnects', async () => {
    const grand = device('grand', 'Studio 88');
    const other = device('other', 'Oxygen 61');
    settings.set({ midiInput: grand.id });
    const { access, hub } = await connect(grand, other);
    const pause = vi.fn();
    hub.onDeviceLost(pause);
    grand.onmidimessage?.({ data: [0x90, 21, 80] });
    access.inputs.delete(other.id);
    access.onstatechange?.();
    expect(hub.held.has(21)).toBe(true);
    expect(pause).not.toHaveBeenCalled();
  });

  it('does not carry an 88-key range over to a new, unmeasured port', async () => {
    const piano = device('piano', 'Concert 88');
    const unknown = device('unknown', 'USB MIDI');
    const { access } = await connect(piano);
    expect(range()).toEqual([21, 108]);
    access.inputs.clear();
    access.inputs.set(unknown.id, unknown);
    access.onstatechange?.();
    expect(range()).toEqual([36, 96]);
    press(unknown, 21);
    press(unknown, 108);
    expect(range()).toEqual([21, 108]);
  });
});
