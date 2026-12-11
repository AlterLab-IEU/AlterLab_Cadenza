"""Render a song on the Salamander Grand Piano V3 (Yamaha C5, Alexander Holm, CC BY 3.0) the way a good sampler
plays it: all 16 velocity layers, the retuned tuning (Markus Fiedler), each sample started 1 ms before its hammer so the attack
lands on the beat,
dampers that fall when the key comes up or, under the pedal, when the pedal does, the top strings left undamped,
hammer-release noise, string-resonance releases, pedal noise, and a hall.

python piano_render.py <song.json> <out.wav> [--tail 4]
song.json: {"notes": [{t, midi, dur, vel}], "pedal": [[down, up]], "duration": s}   (film/data/opening-night.json)
Library: art-src/SalamanderGrandPiano (git clone of github.com/sfzinstruments/SalamanderGrandPiano).
"""
import json
import math
import os
import re
import sys
from fractions import Fraction
from functools import lru_cache

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

SR = 48000
ROOT = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(ROOT, "..", "art-src", "SalamanderGrandPiano")
DATA = os.path.join(LIB, "Data")
SAMPLES = os.path.join(LIB, "Samples")


def text(name):
    return open(os.path.join(DATA, name), encoding="utf-8").read()


def defines(name):
    return {k: v for k, v in re.findall(r"#define \$(\w+)\s+(\S+)", text(name))}


# ---------------------------------------------------------------- the instrument, read from its SFZ data
def region_lines(name):
    return [dict(re.findall(r"(\w+)=(\S+)", line)) for line in text(name).splitlines() if line.strip().startswith("<region>")]


REGIONS = [
    {"label": int(r["region_label"]), "tune": int(r["tune"].replace("$TUNE", "")), "off": int(r["OFFSET"].replace("$OFF", "")),
     "lo": int(r["lokey"]), "hi": int(r["hikey"]), "key": int(r["pitch_keycenter"]), "name": r["sample"].split("$VEL")[0]}
    for r in region_lines("region.txt")
]
VELS = [(int(n), int(lo), int(hi)) for n, lo, hi in re.findall(r"vel_(\d+)\.txt\" lovel=(\d+) hivel=(\d+)", text("notes.txt"))]
TUNES = {int(k[4:]): int(v) for k, v in defines("tune_ret.txt").items() if k.startswith("TUNE")}
assert len(REGIONS) == 30 and len(VELS) == 16, (len(REGIONS), len(VELS))


def parse_groups(name):
    """Regions of a simple SFZ include: <group> attributes carried onto the <region> lines after them."""
    out, grp = [], {}
    for line in text(name).splitlines():
        line = line.split("//")[0].strip()
        if line.startswith("<group>"):
            grp = dict(re.findall(r"(\w+)=(\S+)", line))
        elif line.startswith("<region>"):
            r = dict(grp)
            r.update(re.findall(r"(\w+)=(\S+)", line))
            out.append(r)
    return out


HARM = [r for r in parse_groups("str_res.txt") if r.get("group_label") in ("harmL", "harmS")]
REL = {int(r["key"]): r["sample"].replace("$EXT", "flac") for r in parse_groups("hammer.txt") if "key" in r}


@lru_cache(maxsize=None)
def load(name):
    x, sr = sf.read(os.path.join(SAMPLES, name), dtype="float32", always_2d=True)
    assert sr == SR, (name, sr)
    return x


def rate_fraction(ratio):
    f = Fraction(ratio).limit_denominator(600)
    return f.numerator, f.denominator


@lru_cache(maxsize=None)
def pitched(name, offset, ratio_key):
    """The sample from its attack, played back `ratio` times faster (polyphase resampling, no aliasing)."""
    x = load(name)[offset:]
    ratio = ratio_key / 1e6
    if abs(ratio - 1) < 1e-6:
        y = x.copy()
    else:
        num, den = rate_fraction(ratio)
        y = resample_poly(x, den, num, axis=0).astype(np.float32)
    n = min(len(y), int(0.0015 * SR))
    y[:n] *= np.linspace(0, 1, n, dtype=np.float32)[:, None]
    return y


@lru_cache(maxsize=None)
def attack(name):
    """Where the hammer lands in a sample: the first point at 5 % of its peak. The note starts 1 ms before that, so
    the whole transient is kept and the attack still falls on the beat."""
    x = np.abs(load(name)).max(axis=1)
    onset = int(np.argmax(x > 0.05 * x.max()))
    return max(0, onset - int(0.001 * SR)), onset


def layer_for(vel):
    for n, lo, hi in VELS:
        if lo <= vel <= hi:
            return n
    return VELS[-1][0]


def region_for(midi):
    for r in REGIONS:
        if r["lo"] <= midi <= r["hi"]:
            return r
    return REGIONS[0] if midi < REGIONS[0]["lo"] else REGIONS[-1]


def amp(vel, veltrack=0.73):
    """SFZ amp_veltrack over the default velocity curve (v/127)^2: the library's own 73 %."""
    return 1 - veltrack * (1 - (vel / 127) ** 2)


def damper_tau(midi):
    """How fast a damper stops a string: long in the bass, short in the treble."""
    return 0.32 * math.exp(-(midi - 21) / 40) + 0.05


HAS_DAMPER = lambda midi: midi < 90  # noqa: E731  (the top of a grand has no dampers)


def pedalled(pedal, t):
    for d, u in pedal:
        if d < t < u:
            return u
    return t


def render(song, tail=4.0):
    total = song["duration"] + tail
    N = int(math.ceil(total * SR))
    out = np.zeros((N, 2), np.float32)
    pedal = [tuple(p) for p in song.get("pedal") or []]
    notes = sorted(song["notes"], key=lambda n: (n["t"], n["midi"]))
    # the time each key is struck again cuts the previous strike short (the hammer takes over the string)
    next_strike = {}
    restrike = {}
    for n in reversed(notes):
        restrike[id(n)] = next_strike.get(n["midi"])
        next_strike[n["midi"]] = n["t"]
    for n in notes:
        midi, vel, t0 = n["midi"], int(n["vel"]), n["t"]
        key_up = t0 + n["dur"]
        damp = pedalled(pedal, key_up)
        nxt = restrike[id(n)]
        if nxt is not None:
            damp = min(damp, nxt)
        layer = layer_for(vel)
        reg = region_for(midi)
        name = f"{reg['name']}v{layer}.flac"
        cents = (midi - reg["key"]) * 100 + TUNES.get(reg["tune"], 0)
        ratio = 2 ** (cents / 1200)
        start, onset = attack(name)
        y = pitched(name, start, int(round(ratio * 1e6)))
        g = amp(vel) * 0.55
        i0 = max(0, int(round(t0 * SR)) - int(round((onset - start) / ratio)))
        # how the string stops: its damper (when the key, or the pedal holding it, comes up), or the next strike of
        # the same key; the top strings have no dampers and ring until struck again
        restruck = nxt is not None and nxt <= damp
        if HAS_DAMPER(midi) or restruck:
            tau = 0.08 if restruck else damper_tau(midi)
            stop = damp if HAS_DAMPER(midi) else nxt
            ring = max(0, int((stop - t0) * SR))
            seg_len = min(len(y), ring + int(tau * 7 * SR))
            env = np.ones(seg_len, np.float32)
            if seg_len > ring:
                env[ring:] = np.exp(-np.arange(seg_len - ring, dtype=np.float32) / (tau * SR))
            seg = y[:seg_len] * env[:, None]
        else:
            seg = y
        seg_len = min(len(seg), N - i0)
        if seg_len > 0:
            out[i0:i0 + seg_len] += g * seg[:seg_len]
        # the key coming up: hammer and damper noise, quiet
        if midi in REL:
            r = load(REL[midi])
            gr = 10 ** (-37 / 20) * (1 - 0.82 * (1 - (vel / 127) ** 2)) * 1.8
            j = int(round(key_up * SR))
            m = min(len(r), N - j)
            if m > 0:
                out[j:j + m] += gr * r[:m]
        # the damper landing on a long-held string: its resonance release
        if HAS_DAMPER(midi) and damp - t0 > 0.3:
            cand = [h for h in HARM if int(h["lokey"]) <= midi <= int(h["hikey"])
                    and ((h["group_label"] == "harmL" and vel >= 45) or (h["group_label"] == "harmS" and vel <= 44))]
            if cand:
                h = cand[0]
                held = damp - t0
                gh = 10 ** ((float(h.get("volume", 0)) - 22 - float(h.get("rt_decay", 6)) * min(held, 6)) / 20) * amp(vel, float(h.get("amp_veltrack", 90)) / 100)
                hc = (midi - int(h["pitch_keycenter"])) * 100
                hy = pitched(h["sample"].replace("$EXT", "flac"), 0, int(round(2 ** (hc / 1200) * 1e6)))
                j = int(round(damp * SR))
                m = min(len(hy), N - j)
                if m > 0:
                    out[j:j + m] += gh * hy[:m]
    # pedal noise, well under the notes
    for k, (d, u) in enumerate(pedal):
        for t, nm, db in ((d, f"pedalD{1 + k % 2}.flac", -30), (u, f"pedalU{1 + k % 2}.flac", -30)):
            try:
                p = load(nm)
            except Exception:  # noqa: BLE001
                continue
            j = int(round(t * SR))
            m = min(len(p), N - j)
            if m > 0:
                out[j:j + m] += 10 ** (db / 20) * p[:m]
    return out


# ---------------------------------------------------------------- the room
def hall_ir(seconds=3.2, seed=4):
    """A stereo hall: 22 ms pre-delay, early reflections that differ between the ears, a tail that decays faster in
    the treble (RT60 2.3 s low, 1.9 s mid, 1.0 s high)."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = np.zeros((n, 2), np.float32)
    for ch in range(2):
        noise = rng.standard_normal(n)
        bands = []
        for (lo, hi, rt) in ((None, 400, 2.3), (400, 4000, 1.9), (4000, None, 1.0)):
            if lo is None:
                sos = butter(2, hi, "low", fs=SR, output="sos")
            elif hi is None:
                sos = butter(2, lo, "high", fs=SR, output="sos")
            else:
                sos = butter(2, [lo, hi], "band", fs=SR, output="sos")
            bands.append(sosfilt(sos, noise) * np.exp(-6.91 * t / rt))
        tail = sum(bands) * np.minimum(1, t / 0.05) ** 1.5
        ir[:, ch] = tail.astype(np.float32)
        for k in range(7):
            d = 0.022 + rng.uniform(0.004, 0.07) + k * 0.003
            ir[int(d * SR), ch] += 0.6 * (0.8 ** k) * (1 if rng.random() > 0.5 else -1)
    pre = int(0.022 * SR)
    ir = np.concatenate([np.zeros((pre, 2), np.float32), ir])
    return ir / np.sqrt((ir ** 2).sum(axis=0, keepdims=True))


def master(dry):
    ir = hall_ir()
    wet = np.stack([fftconvolve(dry[:, c], ir[:, c])[: len(dry)] for c in range(2)], axis=1).astype(np.float32)
    mix = dry + 0.26 * wet
    mix = sosfilt(butter(2, 28, "high", fs=SR, output="sos"), mix, axis=0)
    return mix.astype(np.float32)


if __name__ == "__main__":
    song = json.load(open(sys.argv[1], encoding="utf-8"))
    out_path = sys.argv[2]
    tail = float(sys.argv[sys.argv.index("--tail") + 1]) if "--tail" in sys.argv else 4.0
    dry = render(song, tail)
    mix = master(dry)
    peak = float(np.abs(mix).max())
    mix *= 0.89 / max(peak, 1e-9)
    sf.write(out_path, mix, SR, subtype="PCM_24")
    print(f"rendered {len(song['notes'])} notes, {len(mix) / SR:.2f} s, peak before trim {20 * math.log10(peak):.1f} dBFS, {pitched.cache_info().currsize} pitched samples")
