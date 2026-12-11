"""Soundtrack for the Cadenza launch film: Rachmaninoff's Prelude in C-sharp minor as film/perform.py plays it, on the
Salamander grand (film/audio/rach-film.wav, made by piano_render.py), on the film clock (film time = song time).

Nothing is added to the piano. The ppp chorale, the hush before the Agitato and the last chord come up a few dB so they
read on a laptop (the piece itself spans ppp to sffff), the last chord rings and closes over the final second, loudness goes to -17 LUFS, and a look-ahead limiter keeps sample peaks
under -2.2 dBFS so the AAC encode stays under -1 dBTP. At -17 LUFS the limiter touches about 18 attacks of the climaxes
by under 2 dB and one by about 4 dB; at -16 it would take 4.8 dB off three. Its largest gain reduction is printed: a
piano shows it at once if it works hard.
python launch_sound.py  ->  out/launch_soundtrack.wav
"""
import os

import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d

from sound import lufs

ROOT = os.path.dirname(os.path.abspath(__file__))
SR = 48000
DUR = 90.0
N = int(DUR * SR)
TARGET = -17.0
CEIL = 10 ** (-2.2 / 20)


def gain_curve():
    """dB over film time: knots (t, dB), linear between."""
    knots = [(0.0, 0.0), (7.3, 0.0), (7.9, 6.0), (23.5, 6.0), (27.7, 5.0), (28.2, 2.0), (33.4, 2.0), (33.9, 0.0),
             (68.3, 0.0), (69.0, 2.0), (77.4, 2.0), (78.2, 7.0), (90.0, 8.0)]
    t = np.arange(N) / SR
    return 10 ** (np.interp(t, [k[0] for k in knots], [k[1] for k in knots]) / 20)


def limiter(x, ceil=CEIL, look=0.003, release=0.12):
    """Gain from the peak a few ms ahead, attacked over the look-ahead and released smoothly: no clipping, no distortion
    of the attack it catches."""
    la = int(look * SR)
    peak = maximum_filter1d(np.abs(x).max(axis=1), size=2 * la + 1, origin=0)
    want = np.minimum(1.0, ceil / np.maximum(peak, 1e-9))
    g = np.empty_like(want)
    a = np.exp(-1.0 / (release * SR))
    cur = 1.0
    for i in range(len(want)):  # one pole: instant down (already looked ahead), slow up
        cur = want[i] if want[i] < cur else a * cur + (1 - a) * want[i]
        g[i] = cur
    # smooth the corners of the attack over the look-ahead
    k = np.hanning(2 * la + 1)
    g = np.minimum(g, np.convolve(np.pad(g, la, mode="edge"), k / k.sum(), "valid"))
    return x * g[:, None], float(20 * np.log10(g.min()))


def main():
    x, sr = sf.read(os.path.join(ROOT, "audio", "rach-film.wav"), dtype="float64", always_2d=True)
    assert sr == SR, sr
    x = x[:N].copy()
    if len(x) < N:
        x = np.pad(x, ((0, N - len(x)), (0, 0)))
    x *= gain_curve()[:, None]
    t = np.arange(N) / SR
    x *= np.where(t < 88.6, 1.0, np.cos(np.clip((t - 88.6) / 1.4, 0, 1) * np.pi / 2) ** 1.5)[:, None]
    x *= 10 ** ((TARGET - lufs(x)) / 20)
    x, gr = limiter(x)
    # the limiter took a little loudness off the loudest bars: give it back once, and limit again
    x *= 10 ** ((TARGET - lufs(x)) / 20)
    x, gr2 = limiter(x)
    gr = min(gr, gr2)
    out = os.path.join(ROOT, "out", "launch_soundtrack.wav")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sf.write(out, x, SR, subtype="PCM_24")
    print(f"launch soundtrack {DUR:.2f} s, {lufs(x):.2f} LUFS, peak {20 * np.log10(np.abs(x).max()):.2f} dBFS, limiter at most {gr:.1f} dB")


if __name__ == "__main__":
    main()
