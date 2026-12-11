"""Build Cadenza's piano from the Salamander Grand Piano V3 (Yamaha C5, Alexander Holm, CC BY 3.0).

A light cut of the same instrument the launch film is played on: four of its sixteen velocity layers (v6, v10, v12,
v15 for the app's PP, MP, MF and FF), all thirty sampled notes, A0 to C8, a minor third apart. Each sample is started
1 ms before its hammer lands, retuned (Markus Fiedler's tuning, from the library's own data), trimmed to the length
the app keeps of that note plus half a second, peak-normalised the way the app expects, and written as Ogg Vorbis.

python scripts/build-piano.py [path to the SalamanderGrandPiano clone]   (default art-src/SalamanderGrandPiano)
Writes public/samples/salamander/*.ogg and checks them against public/samples/salamander/layers.json.
"""
import json
import math
import os
import re
import sys
from fractions import Fraction

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
LIB = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "art-src", "SalamanderGrandPiano")
OUT = os.path.join(ROOT, "public", "samples", "salamander")
SR = 48000
LAYERS = [("PP", 6, [1, 67]), ("MP", 10, [68, 84]), ("MF", 12, [85, 100]), ("FF", 15, [101, 127])]
PEAK = 0.98


def keep_seconds(midi):
    """The app's own trim (src/audio/pianoLaw.ts keepSeconds), so nothing is shipped that is never played."""
    return max(3.0, min(8.0, 9 - (midi - 21) * 0.075))


def data(name):
    return open(os.path.join(LIB, "Data", name), encoding="utf-8").read()


regions = []
for line in data("region.txt").splitlines():
    if line.strip().startswith("<region>"):
        r = dict(re.findall(r"(\w+)=(\S+)", line))
        regions.append((int(r["pitch_keycenter"]), r["sample"].split("$VEL")[0], int(r["tune"].replace("$TUNE", ""))))
tunes = {int(k): int(v) for k, v in re.findall(r"#define \$TUNE(\d+)\s+(-?\d+)", data("tune_ret.txt"))}
assert len(regions) == 30 and len(tunes) == 30, (len(regions), len(tunes))


def ratio_fraction(cents):
    f = Fraction(2 ** (cents / 1200)).limit_denominator(1000)
    return f.numerator, f.denominator


manifest = []
os.makedirs(OUT, exist_ok=True)
written = 0
for name, v, vel_range in LAYERS:
    samples = []
    for key, note, tune_id in regions:
        x, sr = sf.read(os.path.join(LIB, "Samples", f"{note}v{v}.flac"), dtype="float64", always_2d=True)
        assert sr == SR, sr
        env = np.abs(x).max(axis=1)
        onset = int(np.argmax(env > 0.05 * env.max()))
        x = x[max(0, onset - int(0.001 * SR)):]
        cents = tunes[tune_id]
        if cents:
            # playing the root sample this much faster puts the note where the retuned instrument has it
            up, down = ratio_fraction(cents)
            x = resample_poly(x, down, up, axis=0)
        n = min(len(x), int((keep_seconds(key) + 0.5) * SR))
        x = x[:n]
        fade = int(0.3 * SR)
        x[-fade:] *= (0.5 + 0.5 * np.cos(np.linspace(0, math.pi, fade)))[:, None]
        x *= PEAK / np.abs(x).max()
        file = f"{name} {note}"
        sf.write(os.path.join(OUT, f"{file}.ogg"), x.astype(np.float32), SR, format="OGG", subtype="VORBIS")
        samples.append([key, file])
        written += 1
    manifest.append({"name": name, "vel_range": vel_range, "source": f"v{v}", "samples": samples})

path = os.path.join(OUT, "layers.json")
if os.path.exists(path):
    committed = json.load(open(path, encoding="utf-8"))
    if committed != manifest:
        print("layers.json differs from what this build makes; rewriting it")
open(path, "w", encoding="utf-8").write("[\n" + ",\n".join(json.dumps(layer) for layer in manifest) + "\n]\n")
size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith(".ogg"))
print(f"cadenza: built {written} Salamander samples, {size / 1e6:.1f} MB, in {OUT}")
