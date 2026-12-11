"""Check the cut: every planned cut on the beat grid, every cut found in the encoded picture, the note that lands on
each cut, the picture in sync with the sound, and the delivery loudness.   python verify.py <final.mp4>
Writes out/verify.json and out/cuts.jpg (a frame after every cut, labelled bar.beat and the measured offsets)."""
import json
import os
import re
import subprocess
import sys

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFont

import importlib

# the cut to check: render (the paper film) or launch (the launch film), from the CUT environment variable
R = importlib.import_module(os.environ.get("CUT", "render"))
PREFIX = "" if R.__name__ == "render" else R.__name__ + "_"

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "out")
BEAT, BAR = 0.5, 2.0
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")


def barbeat(t):
    if hasattr(R, "barbeat"):
        return R.barbeat(t)
    bar = int(t // BAR) + 1
    beat = (t % BAR) / BEAT + 1
    return f"{bar}.{beat:g}"


def detected_cuts(mp4):
    p = subprocess.run([FFMPEG, "-hide_banner", "-i", mp4, "-vf", "select='gt(scene,0.12)',showinfo", "-an", "-f", "null", "-"],
                       capture_output=True, text=True)
    return [float(m) for m in re.findall(r"pts_time:([0-9.]+)", p.stderr)]


def scene_scores(mp4):
    """Frame-to-frame scene score for every frame (to tell a soft cut from a missed one)."""
    p = subprocess.run([FFMPEG, "-hide_banner", "-i", mp4, "-vf", "select='gte(scene,0)',metadata=print", "-an", "-f", "null", "-"],
                       capture_output=True, text=True)
    ts = [float(x) for x in re.findall(r"pts_time:([0-9.]+)", p.stderr)]
    sc = [float(x) for x in re.findall(r"lavfi\.scene_score=([0-9.]+)", p.stderr)]
    return np.array(ts[: len(sc)]), np.array(sc[: len(ts)])


def loudness(mp4):
    p = subprocess.run([FFMPEG, "-hide_banner", "-i", mp4, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    tail = p.stderr[p.stderr.rfind("Summary:"):]
    i = re.search(r"I:\s+(-?[0-9.]+) LUFS", tail)
    tp = re.search(r"Peak:\s+(-?[0-9.]+) dBFS", tail)
    return (float(i.group(1)) if i else None, float(tp.group(1)) if tp else None)


def attack_envelope(wav):
    """A 3 ms energy envelope of the sound above 1.5 kHz, in dB at 1 ms steps. Attacks are broadband; the bass's
    waveform ripples a short envelope by several dB and would hide them."""
    from scipy.signal import butter, sosfiltfilt
    x, sr = sf.read(wav, always_2d=True)
    m = sosfiltfilt(butter(4, 1500, "high", fs=sr, output="sos"), x.mean(1))
    hop = int(0.001 * sr)
    win = int(0.003 * sr)
    e = np.sqrt(np.convolve(m ** 2, np.ones(win) / win, "same")[::hop] + 1e-12)
    return np.arange(len(e)) * hop / sr, 20 * np.log10(e)


def onset_near(tt, le, c, span=0.03, rise_ms=8):
    """The steepest 8 ms rise within +-30 ms of c, timed where it is half way up: (offset s, rise dB)."""
    i0, i1 = int((c - span) * 1000), int((c + span) * 1000)
    seg = le[i0:i1 + rise_ms]
    rise = seg[rise_ms:] - seg[:-rise_ms]
    j = int(np.argmax(rise))
    half = seg[j] + rise[j] / 2
    k = j + int(np.argmax(seg[j:j + rise_ms + 1] >= half))
    return tt[i0 + k] - c, float(rise[j])


def main(mp4):
    R.init()
    cuts = [s["a"] for s in R.SHOTS[1:]]
    report = {"cuts": [], "planned": len(cuts)}
    # 1. the grid
    grid = getattr(R, "GRID", None)
    if grid:
        off_grid = [c for c in cuts if all(abs(c - g) > 1e-9 for g in grid)]
    else:
        off_grid = [c for c in cuts if abs(c / BEAT - round(c / BEAT)) > 1e-9]
    report["off_grid"] = off_grid
    # 2. found in the picture
    det = detected_cuts(mp4)
    ts, sc = scene_scores(mp4)
    # 3. a note on the cut
    tt, le = attack_envelope(getattr(R, "SOUNDTRACK", os.path.join(OUT, "soundtrack.wav")))
    for c in cuts:
        near = [d for d in det if abs(d - c) <= 1.5 / R.FPS]
        k = int(round(c * R.FPS))
        score = float(sc[k]) if k < len(sc) else None
        # a cut between two similar pictures (one song page to the next) scores low but still stands out from its
        # neighbours: count it when the cut frame is at least three times the median change around it
        around = np.concatenate([sc[max(0, k - 7):k - 1], sc[k + 1:k + 7]])
        if not near and score is not None and score >= 0.04 and score >= 3 * float(np.median(around)):
            near = [c]
        off, rise = onset_near(tt, le, c)
        onset_off = off if rise >= 2.5 else None
        report["cuts"].append({"t": c, "barbeat": barbeat(c), "frame": k, "picture_found": bool(near),
                               "picture_offset_frames": round((near[0] - c) * R.FPS, 2) if near else None,
                               "scene_score": round(score, 3) if score is not None else None,
                               "note_on_cut_ms": round(onset_off * 1000, 1) if onset_off is not None else None, "attack_rise_db": round(rise, 1)})
    # the paper flash on the band's entrances fades over three frames: its end is part of that cut
    flashes = [sh["a"] for sh in R.SHOTS if sh.get("flash")]
    report["unplanned_picture_cuts"] = [d for d in det if all(abs(d - c) > 1.5 / R.FPS for c in cuts) and not any(0 < d - f <= 4.5 / R.FPS for f in flashes)]
    # 4. sync of the song shots: decoded song clock of the shown frame against film time
    errs = []
    for s in R.SHOTS:
        if s["kind"] != "sync":
            continue
        for f in range(int(s["a"] * R.FPS), int(s["b"] * R.FPS)):
            _, e = R.frame_for_song(s["take"], f / R.FPS)
            errs.append(abs(e))
    report["sync_ms"] = {"median": round(float(np.median(errs)) * 1000, 1), "p95": round(float(np.percentile(errs, 95)) * 1000, 1), "max": round(float(np.max(errs)) * 1000, 1)}
    # 5. delivery loudness
    i, tp = loudness(mp4)
    report["loudness"] = {"integrated_lufs": i, "true_peak_dbtp": tp}
    json.dump(report, open(os.path.join(OUT, PREFIX + "verify.json"), "w"), indent=1)
    # cut sheet from the encoded file
    thumbs = []
    for c in cuts:
        p = os.path.join(OUT, "_cut.jpg")
        subprocess.run([FFMPEG, "-v", "error", "-y", "-ss", f"{c + 0.5 / R.FPS:.4f}", "-i", mp4, "-frames:v", "1", "-vf", "scale=384:216", p])
        thumbs.append(Image.open(p).convert("RGB"))
    cols = 6
    rows = (len(thumbs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * 384, rows * 262), (24, 24, 24))
    d = ImageDraw.Draw(sheet)
    fnt = ImageFont.truetype(os.path.join(ROOT, "fonts", "Inter-500.ttf"), 15)
    for n, (im, cr) in enumerate(zip(thumbs, report["cuts"])):
        x, y = (n % cols) * 384, (n // cols) * 262
        sheet.paste(im, (x, y))
        ok = cr["picture_found"] or (cr["scene_score"] or 0) > 0.03
        d.text((x + 6, y + 220), f"{cr['t']:.2f} s   bar {cr['barbeat']}", font=fnt, fill=(255, 225, 90))
        note = "held note, no attack" if cr["note_on_cut_ms"] is None else f"attack {cr['note_on_cut_ms']:+.0f} ms"
        pic = f"cut {cr['picture_offset_frames']:+.0f} fr" if cr["picture_found"] else f"soft cut ({cr['scene_score']})"
        d.text((x + 6, y + 240), f"{pic}   {note}", font=fnt, fill=(170, 230, 170) if ok else (255, 120, 120))
    sheet.save(os.path.join(OUT, PREFIX + "cuts.jpg"), quality=90)
    print(json.dumps({k: v for k, v in report.items() if k != "cuts"}, indent=1))
    found = sum(1 for c in report["cuts"] if c["picture_found"])
    on_note = sum(1 for c in report["cuts"] if c["note_on_cut_ms"] is not None and abs(c["note_on_cut_ms"]) <= 1000 / R.FPS / 2)
    report["summary"] = {"cuts": len(cuts), "on_grid": len(cuts) - len(off_grid), "found_in_picture": found, "attack_within_half_frame": on_note}
    json.dump(report, open(os.path.join(OUT, PREFIX + "verify.json"), "w"), indent=1)
    print(f"cuts {len(cuts)}: on grid {len(cuts) - len(off_grid)}, found in picture {found}, a note attack within half a frame {on_note}")


if __name__ == "__main__":
    main(sys.argv[1])
