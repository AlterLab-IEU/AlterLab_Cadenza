"""Soundtrack for the Cadenza promo: Opening Night as the app renders it, on the film clock (film time = song time).

Light gain riding (the solo-piano intro and the breakdown come up a little), pencil strokes where the red pencil
draws on screen, an ending on the last chord, loudness to -14 LUFS and peaks under -2.2 dBFS so the AAC encode stays
under -1 dBTP.   python sound.py  ->  out/soundtrack.wav
"""
import os

import numpy as np
import soundfile as sf
from scipy.signal import butter, lfilter, sosfilt

ROOT = os.path.dirname(os.path.abspath(__file__))
SR = 48000
DUR = 90.0
N = int(DUR * SR)


def lufs(x):
    """BS.1770-4 integrated loudness (48 kHz)."""
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]
    y = lfilter(b2, a2, lfilter(b1, a1, x, axis=0), axis=0)
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    ms = np.array([np.mean(y[i:i + blk] ** 2, axis=0).sum() for i in range(0, len(y) - blk, hop)])
    lk = -0.691 + 10 * np.log10(ms + 1e-12)
    g = ms[lk > -70]
    rel = -0.691 + 10 * np.log10(g.mean()) - 10
    g2 = ms[(lk > -70) & (lk > rel)]
    return -0.691 + 10 * np.log10(g2.mean())


def gain_curve():
    """dB over film time: knots (t, dB), linear between."""
    knots = [(0.0, 4.5), (15.5, 4.5), (16.0, 0.0), (63.9, 0.0), (64.15, 4.0), (71.6, 4.0), (72.0, 0.0), (90.0, 0.0)]
    t = np.arange(N) / SR
    db = np.interp(t, [k[0] for k in knots], [k[1] for k in knots])
    return 10 ** (db / 20)


def pencil(seed, dur=0.42):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    sos = butter(2, [1800, 6500], "band", fs=SR, output="sos")
    s = sosfilt(sos, noise)
    # graphite catching paper fibres: a grainy amplitude at 40 to 70 Hz
    grain = np.abs(np.convolve(rng.standard_normal(n), np.ones(int(SR / 55)) / (SR / 55), "same"))
    grain /= grain.max() + 1e-9
    env = np.minimum(1, t / 0.03) * np.exp(-np.maximum(0, t - dur * 0.55) * 14)
    return 0.6 * s * (0.35 + 0.65 * grain) * env


def main():
    x, sr = sf.read(os.path.join(ROOT, "audio", "opening-night.wav"), dtype="float64", always_2d=True)
    assert sr == SR, sr
    x = x[:N].copy()
    if len(x) < N:
        x = np.pad(x, ((0, N - len(x)), (0, 0)))
    x *= gain_curve()[:, None]
    # the red pencil draws the title underline (3.0 s), under "band" (16.95 s), under "Play" (72.95 s), the end card (88.05 s)
    for k, (at, g) in enumerate([(3.0, 0.11), (16.95, 0.08), (72.95, 0.08), (88.05, 0.09)]):
        p = pencil(20 + k)
        i = int(at * SR)
        n = min(len(p), N - i)
        x[i:i + n, 0] += g * p[:n] * 0.9
        x[i:i + n, 1] += g * p[:n] * 1.1
    # the last chord: let it ring, then close over the final 1.3 s
    t = np.arange(N) / SR
    fade = np.where(t < 88.7, 1.0, np.cos(np.clip((t - 88.7) / 1.3, 0, 1) * np.pi / 2) ** 1.5)
    x *= fade[:, None]
    x[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))[:, None]
    # loudness, then a soft ceiling
    for _ in range(4):
        x *= 10 ** ((-14.0 - lufs(x)) / 20)
        ceil = 10 ** (-2.2 / 20)
        if np.abs(x).max() > ceil:
            th = 10 ** (-6.0 / 20)
            a = np.abs(x)
            x = np.where(a > th, np.sign(x) * (th + (ceil - th) * np.tanh((a - th) / (ceil - th))), x)
    os.makedirs(os.path.join(ROOT, "out"), exist_ok=True)
    sf.write(os.path.join(ROOT, "out", "soundtrack.wav"), x, SR, subtype="PCM_24")
    print(f"soundtrack {DUR:.2f} s, {lufs(x):.2f} LUFS, peak {20 * np.log10(np.abs(x).max()):.2f} dBFS")


if __name__ == "__main__":
    main()
