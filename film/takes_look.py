"""Contact sheets of raw takes, for choosing moments and crops.  python inspect.py"""
import os
import sys

from PIL import Image, ImageDraw

import render as R

R.init()
OUT = os.path.join(R.ROOT, "out", "inspect")
os.makedirs(OUT, exist_ok=True)


def sheet(name, items, cols=6, w=480):
    h = int(w * 9 / 16)
    rows = (len(items) + cols - 1) // cols
    S = Image.new("RGB", (cols * w, rows * (h + 20)), (20, 20, 20))
    d = ImageDraw.Draw(S)
    for i, (label, im) in enumerate(items):
        x, y = (i % cols) * w, (i // cols) * (h + 20)
        S.paste(im.resize((w, h), Image.BILINEAR), (x, y + 20))
        d.text((x + 4, y + 3), label, fill=(255, 220, 0))
    S.save(os.path.join(OUT, name + ".jpg"), quality=85)


def by_song(take, times):
    return [(f"{take} s={t:.1f}", R.load_src(take, R.frame_for_song(take, t)[0])) for t in times]


def by_event(take, ev, offs):
    tk = R.take(take)
    w0 = tk["events"][ev]
    return [(f"{ev} +{o:.1f}", R.load_src(take, R.frame_for_wall(take, w0 + o))) for o in offs]


only = sys.argv[1:] or ["dd", "games", "session", "results"]
if "dd" in only:
  sheet("dd", by_song("play_dd", [x * 0.5 for x in range(30, 38)] + [x * 0.5 for x in range(46, 54)] + [x * 0.5 for x in range(62, 70)]))
if "games" in only:
  for g in ["notehunt", "chordsiege", "updraft", "scalerunner", "echo"]:
    sheet("g_" + g, by_event("games", "game:" + g, [6.0 + 0.5 * k for k in range(26)]))
if "session" in only:
  tk = R.take("session")
  sheet("session", [(e["label"] + f" +{o}", R.load_src("session", R.frame_for_wall("session", e["wall"] + o))) for e in tk["all_events"] for o in (0.3, 1.5)])
if "results" in only:
  sheet("results", by_event("play_full", "results", [0.5, 1.0, 1.5, 2.0, 3.0, 4.0]))
print("ok")
