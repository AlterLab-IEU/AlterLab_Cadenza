"""Cadenza promo, 90 s, cut on the beat of its own soundtrack.

The soundtrack is Opening Night (120 BPM, 45 bars, exactly 90 s) rendered offline by the app, so film time is song
time: a beat every 0.5 s, a bar every 2 s, the band in at 16 s, the breakdown 64 to 72 s, the last chord at 88 s.
Every cut sits on that grid (checked in verify.py). Song shots show the frame whose code bar carries the same song time
as the film, so the notes on screen land with the notes you hear.

python render.py codes                 decode the song clock from every frame of the song takes
python render.py preview t1 t2 ...     render single frames to out/preview_<t>.jpg
python render.py sheet                 one frame per shot to out/shots.jpg
python render.py frames [a b]          render frames a..b (default all) to out/frames/ (parallel)
"""
import json
import math
import os
import sys
from functools import lru_cache
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
TAKES = os.path.join(ROOT, "takes")
OUT = os.path.join(ROOT, "out")
FONTS = os.path.join(ROOT, "fonts")
W, H, FPS = 1920, 1080, 30
TOTAL = 90.0
NFR = int(TOTAL * FPS)
SW, SH = 2880, 1620  # source frames (1920x1080 at 1.5x); frames of other sizes are scaled to fit

PAPER = (246, 242, 233)
PAPER_B = (251, 248, 241)
PAPER_3 = (230, 223, 207)
INK = (27, 26, 23)
RED = (194, 54, 43)
RED_D = (154, 42, 34)
BLUE = (47, 93, 168)
GRAPH = (100, 96, 87)

NAME = "Cadenza"  # working name; the film re-renders with the chosen one in two minutes
SONG = json.load(open(os.path.join(ROOT, "data", "opening-night.json"), encoding="utf-8"))


@lru_cache(None)
def font(name, size):
    return ImageFont.truetype(os.path.join(FONTS, name + ".ttf"), size)


def ease(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def ease_out(x):
    x = min(1.0, max(0.0, x))
    return 1 - (1 - x) ** 3


def lerp(a, b, k):
    return a + (b - a) * k


def mix(c1, c2, k):
    return tuple(int(round(lerp(a, b, k))) for a, b in zip(c1, c2))


# ---------------------------------------------------------------- takes
@lru_cache(None)
def take(name):
    d = json.load(open(os.path.join(TAKES, name, "take.json"), encoding="utf-8"))
    walls = np.array([f["wall"] for f in d["frames"]])
    ev = {}
    for e in d["events"]:
        ev.setdefault(e["label"], e["wall"])
    codes = None
    p = os.path.join(TAKES, name, "codes.json")
    if os.path.exists(p):
        codes = np.array(json.load(open(p)), dtype=float)
    return {"files": [f["file"] for f in d["frames"]], "walls": walls, "events": ev, "codes": codes, "all_events": d["events"]}


def decode_code(path):
    im = Image.open(path)
    im.draft("RGB", (SW // 2, SH // 2))
    im = im.convert("L")
    sc = im.width / W  # 0.75 at half scale
    y = int(round((H - 3) * sc))
    bits = []
    for k in range(26):
        x = int(round((k * 8 + 4) * sc))
        bits.append(1 if im.getpixel((x, y)) > 128 else 0)
    if bits[0] != 1 or bits[1] != 0 or bits[25] != 1:
        return None
    data = bits[2:24]
    if sum(data) % 2 != bits[24]:
        return None
    v = 0
    for b in data:
        v = v * 2 + b
    return v / 1000.0 - 10.0


def _decode_job(args):
    return decode_code(args)


def build_codes(name):
    t = take(name)
    paths = [os.path.join(TAKES, name, "frames", f) for f in t["files"]]
    with Pool(min(20, os.cpu_count() or 4)) as p:
        res = p.map(_decode_job, paths, chunksize=40)
    codes = [float("nan") if r is None else r for r in res]
    json.dump(codes, open(os.path.join(TAKES, name, "codes.json"), "w"))
    ok = [c for c in codes if not math.isnan(c)]
    print(f"{name}: {len(ok)}/{len(codes)} frames coded, song {min(ok):.2f} .. {max(ok):.2f}")


def frame_for_song(name, s):
    """Index of the frame whose song clock is nearest s (the last such frame before the song ended)."""
    t = take(name)
    c = t["codes"]
    good = np.where(~np.isnan(c))[0]
    cs = c[good]
    i = int(np.argmin(np.abs(cs - s)))
    return int(good[i]), float(cs[i] - s)


def frame_for_wall(name, w):
    t = take(name)
    i = int(np.searchsorted(t["walls"], w, side="right") - 1)
    return max(0, min(len(t["walls"]) - 1, i))


@lru_cache(maxsize=6)
def load_src(name, idx):
    t = take(name)
    im = Image.open(os.path.join(TAKES, name, "frames", t["files"][idx])).convert("RGB")
    # the code bar (bottom-left 208x6 CSS px) is painted over with the row just above it
    if t["codes"] is not None:
        sc = im.width / W
        y0 = int(im.height - 7 * sc)
        strip = im.crop((0, y0 - 2, int(214 * sc), y0 - 1)).resize((int(214 * sc), im.height - y0))
        im.paste(strip, (0, y0))
    return im


def camera(im, cx, cy, zoom):
    """cx, cy: centre in output-normalised coords; zoom >= 1. Works for 1x and 1.5x source frames."""
    sw, sh = im.size
    cw, ch = sw / zoom, sh / zoom
    x0 = min(max(cx * sw - cw / 2, 0), sw - cw)
    y0 = min(max(cy * sh - ch / 2, 0), sh - ch)
    if abs(cw - W) < 1 and abs(ch - H) < 1:
        return im.crop((int(round(x0)), int(round(y0)), int(round(x0)) + W, int(round(y0)) + H))
    return im.resize((W, H), Image.LANCZOS, box=(x0, y0, x0 + cw, y0 + ch), reducing_gap=None)


# ---------------------------------------------------------------- paper and grain
@lru_cache(None)
def grain(k):
    rng = np.random.default_rng(100 + k)
    g = rng.normal(0, 1, (H // 2, W // 2)).astype(np.float32)
    g = np.clip(128 + g * 9, 0, 255).astype(np.uint8)
    return Image.fromarray(g, "L").resize((W, H), Image.BILINEAR)


@lru_cache(None)
def vignette():
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.sqrt(((x - W / 2) / (W / 2)) ** 2 + ((y - H / 2) / (H / 2)) ** 2)
    v = np.clip((r - 0.62) / 0.75, 0, 1) ** 1.6
    return Image.fromarray((255 - v * 30).astype(np.uint8), "L")


@lru_cache(None)
def paper():
    rng = np.random.default_rng(7)
    base = np.array(PAPER, np.float32)[None, None, :] * np.ones((H, W, 3), np.float32)
    fib = rng.normal(0, 1, (H // 4, W // 4)).astype(np.float32)
    fib = np.array(Image.fromarray(np.clip(128 + fib * 30, 0, 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.2)), np.float32)
    base += (fib[..., None] - 128) * 0.05
    return Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")


def finish(img, f):
    """Shared look: a whisper of grain and a soft vignette so the app footage and the cards read as one film."""
    g = grain(f % 6)
    img = Image.blend(img, ImageChops.overlay(img, Image.merge("RGB", (g, g, g))), 0.35)
    v = vignette()
    return ImageChops.multiply(img, Image.merge("RGB", (v, v, v)))


# ---------------------------------------------------------------- typography
def text_w(fnt, s, track=0):
    if not track:
        return fnt.getlength(s)
    return sum(fnt.getlength(ch) for ch in s) + track * (len(s) - 1)


def draw_tracked(d, xy, s, fnt, fill, track):
    x, y = xy
    for ch in s:
        d.text((x, y), ch, font=fnt, fill=fill)
        x += fnt.getlength(ch) + track


def reveal_layer(size, draw_fn, k, soft=60):
    """Draw onto an RGBA layer and reveal it left to right by k (0..1) with a soft edge, like ink taking."""
    lay = Image.new("RGBA", size, (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(lay))
    if k >= 1:
        return lay
    w = size[0]
    edge = k * (w + soft) - soft
    ramp = np.clip((edge - np.arange(w)) / soft + 1, 0, 1).astype(np.float32)
    m = (np.array(lay.getchannel("A"), np.float32) * ramp[None, :]).astype(np.uint8)
    lay.putalpha(Image.fromarray(m, "L"))
    return lay


def pencil_line(d, x0, y0, x1, k, color=RED, width=4, wobble=1.2, seed=3):
    """A hand-drawn red pencil stroke from x0 to x1 at y0, drawn up to k."""
    if k <= 0:
        return
    rng = np.random.default_rng(seed)
    n = 40
    xs = np.linspace(x0, x1, n)
    ys = y0 + np.cumsum(rng.normal(0, wobble, n)) * 0.35 + np.linspace(0, 3, n)
    m = max(2, int(n * min(1, k)))
    pts = list(zip(xs[:m], ys[:m]))
    d.line(pts, fill=color, width=width, joint="curve")


def caption(img, c, t):
    """Lower-left annotation: a red rule draws, the kicker appears, the title inks in."""
    a = c["a"]
    lt = t - a
    if lt < 0 or t >= c["b"]:
        return img
    big = c.get("big", False)
    kf = font("Inter-600", 21 if not big else 23)
    tf = font("Garamond-Italic-500", 56 if not big else 84)
    title = c["title"]
    lines = title.split("\n")
    tw = max(text_w(tf, ln) for ln in lines)
    kw = text_w(kf, c.get("kicker", ""), 3.2)
    lh = int(tf.size * 1.08)
    pad = 34
    bw = int(max(tw, kw) + pad * 2 + 10)
    bh = int(pad + 30 + lh * len(lines) + pad * 0.7)
    x0 = 96 if not big else int((W - bw) / 2)
    y0 = H - 96 - bh if not big else H - 84 - bh
    k_in = ease_out(lt / 0.35)
    k_out = 1 - ease((t - (c["b"] - 0.12)) / 0.12) if c.get("fade_out") else 1
    alpha = k_in * k_out
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    # paper card with a soft shadow
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle((x0 + 6, y0 + 10, x0 + bw + 6, y0 + bh + 10), fill=(40, 30, 20, int(60 * alpha)))
    sh = sh.filter(ImageFilter.GaussianBlur(14))
    lay = Image.alpha_composite(lay, sh)
    d = ImageDraw.Draw(lay)
    d.rectangle((x0, y0, x0 + bw, y0 + bh), fill=PAPER_B + (int(240 * alpha),))
    # red rule along the top, drawn
    rk = ease_out((lt - 0.05) / 0.4)
    d.rectangle((x0, y0, x0 + int(bw * rk), y0 + 3), fill=RED + (int(255 * alpha),))
    if c.get("kicker"):
        draw_tracked(d, (x0 + pad, y0 + pad - 4), c["kicker"], kf, RED_D + (int(255 * ease((lt - 0.12) / 0.25) * k_out),), 3.2)
    img = Image.alpha_composite(img.convert("RGBA"), lay)
    # title inks in left to right
    ik = ease_out((lt - 0.2) / 0.55)

    def dt(dd):
        for i, ln in enumerate(lines):
            dd.text((x0 + pad, y0 + pad + 30 + i * lh - int(tf.size * 0.18)), ln, font=tf, fill=INK + (int(255 * k_out),))

    tl = reveal_layer((W, H), dt, ik, soft=90)
    img = Image.alpha_composite(img, tl)
    if c.get("underline"):
        u = c["underline"]
        d2 = ImageDraw.Draw(img)
        i, s0, s1 = u
        ln = lines[i]
        ux0 = x0 + pad + text_w(tf, ln[:s0])
        ux1 = x0 + pad + text_w(tf, ln[:s1])
        uy = y0 + pad + 30 + i * lh + int(tf.size * 0.86)
        pencil_line(d2, ux0 - 4, uy, ux1 + 6, ease_out((lt - 0.7) / 0.35), width=5 if big else 4)
    return img.convert("RGB")


# ---------------------------------------------------------------- staff engraving (title and end cards)
LETTER_STEP = {0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6}


def step_of(midi):
    return LETTER_STEP[midi % 12] + 7 * (midi // 12 - 1)


def staff_y(midi, ytop, ybass, space, treble=None):
    if treble if treble is not None else midi >= 60:
        return ytop + 4 * space - (step_of(midi) - step_of(64)) * space / 2
    return ybass + 4 * space - (step_of(midi) - step_of(43)) * space / 2


def draw_grand_staff(img, x0, x1, ytop, space, k_lines, events, t, barlines=(), clef_k=1.0, ink_k=1.0):
    """A grand staff (treble top line at ytop). events: dicts with x, notes [midi], kind q|h|w|e, at, beam (group id or None).
    Chords share one stem; beamed eighths share a beam; every event inks in when it sounds."""
    lay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    gap = space * 7.5
    ybass = ytop + 4 * space + gap
    lw = max(2, int(space * 0.11))
    ga = int(255 * ink_k)
    xl = lerp(x0, x1, ease_out(k_lines))
    for base in (ytop, ybass):
        for i in range(5):
            y = base + i * space
            ld.line((x0, y, xl, y), fill=GRAPH + (ga,), width=lw)
    if k_lines > 0.02:
        ld.line((x0, ytop, x0, ybass + 4 * space), fill=GRAPH + (ga,), width=lw + 1)
    bf = font("Bravura", int(space * 4))
    a = int(255 * ease(clef_k) * ink_k)
    ld.text((x0 + space * 0.6, ytop + 3 * space), "\uE050", font=bf, fill=INK + (a,), anchor="ls")
    ld.text((x0 + space * 0.6, ybass + 1 * space), "\uE062", font=bf, fill=INK + (a,), anchor="ls")
    for bx, bt in barlines:
        if t >= bt:
            ld.line((bx, ytop, bx, ybass + 4 * space), fill=GRAPH + (ga,), width=lw + 1)
    hw = space * 1.18  # notehead width
    stems = {}
    for ev in events:
        if t < ev["at"]:
            continue
        k = ease_out((t - ev["at"]) / 0.12) * ink_k
        col = INK + (int(255 * k),)
        glyph = {"q": "\uE0A4", "e": "\uE0A4", "h": "\uE0A3", "w": "\uE0A2"}[ev["kind"]]
        sz = int(space * 4 * (1.2 - 0.2 * ease_out((t - ev["at"]) / 0.12)))
        x = ev["x"]
        ys = []
        treble = ev.get("staff", "T" if ev["notes"][0] >= 60 else "B") == "T"
        for m in ev["notes"]:
            y = staff_y(m, ytop, ybass, space, treble)
            ys.append(y)
            ld.text((x, y), glyph, font=font("Bravura", sz), fill=col, anchor="lm")
            top, bot = (ytop, ytop + 4 * space) if treble else (ybass, ybass + 4 * space)
            yy = top - space
            while y <= yy + 1:
                ld.line((x - space * 0.35, yy, x + hw + space * 0.35, yy), fill=GRAPH + (int(255 * k),), width=lw)
                yy -= space
            yy = bot + space
            while y >= yy - 1:
                ld.line((x - space * 0.35, yy, x + hw + space * 0.35, yy), fill=GRAPH + (int(255 * k),), width=lw)
                yy += space
        if ev["kind"] == "w":
            continue
        mid = ytop + 2 * space if treble else ybass + 2 * space
        up = ev.get("up", (sum(ys) / len(ys)) > mid)
        if up:
            sx, y_from, y_to = x + hw - lw / 2, max(ys) - space * 0.15, min(ys) - 3.4 * space
        else:
            sx, y_from, y_to = x + lw / 2, min(ys) + space * 0.15, max(ys) + 3.4 * space
        stems[id(ev)] = (sx, y_to, up, k, y_from)
        if ev.get("beam") is None:
            ld.line((sx, y_from, sx, y_to), fill=col, width=lw + 1)
    # beams: drawn across the notes of a group heard so far, sloped with the line and clear of every notehead
    groups = {}
    for ev in events:
        if ev.get("beam") is not None and id(ev) in stems:
            groups.setdefault(ev["beam"], []).append(stems[id(ev)])
    for g, st in groups.items():
        if len(st) == 1:
            sx, sy, up, k, y0 = st[0]
            ld.line((sx, y0, sx, sy), fill=INK + (int(255 * k),), width=lw + 1)
            continue
        xa, xb = st[0][0], st[-1][0]
        up = st[0][2]
        # slope from the first and last notes of the whole group (so the beam does not swing as notes arrive)
        allx = [e["x"] for e in events if e.get("beam") == g]
        ally = [e["_y0"] for e in events if e.get("beam") == g]
        slope = max(-0.08, min(0.08, (ally[-1] - ally[0]) / max(1.0, allx[-1] - allx[0])))
        base = st[0][4] - (3.3 * space if up else -3.3 * space)
        line = lambda x: base + (x - xa) * slope
        clear = 2.6 * space
        shift = 0.0
        for e in [e for e in events if e.get("beam") == g]:
            yy = line(e["x"])
            if up:
                shift = max(shift, yy - (min(e["_ys"]) - clear))
            else:
                shift = min(shift, yy - (max(e["_ys"]) + clear))
        th = space * 0.5
        for (sx, sy, _, k, y0) in st:
            by = line(sx) - shift
            ld.line((sx, y0, sx, by + (th / 2 if up else -th / 2)), fill=INK + (int(255 * k),), width=lw + 1)
        ya, yb = line(xa) - shift, line(xb) - shift
        off = th if up else -th
        kb = st[-1][3]
        ld.polygon([(xa - lw / 2, ya), (xb + lw / 2, yb), (xb + lw / 2, yb + off), (xa - lw / 2, ya + off)], fill=INK + (int(255 * kb),))
    return Image.alpha_composite(img.convert("RGBA"), lay).convert("RGB")


def staff_events(t_from, t_to, x0, span):
    """The song's notes from t_from to t_to as engraving events: chords grouped, eighths beamed by beat."""
    evs = {}
    for n in SONG["notes"]:
        if not (t_from <= n["t"] < t_to):
            continue
        staff = "T" if n["hand"] == "R" else "B"
        evs.setdefault((n["t"], staff), []).append(n)
    out = []
    for (tt, staff), ns in sorted(evs.items()):
        d = ns[0]["dur"]
        kind = "w" if d >= 3.5 else "h" if d >= 0.9 else "q" if d >= 0.45 else "e"
        beat = int(tt // 0.5 + 1e-6)
        out.append({"x": x0 + (tt - t_from) / (t_to - t_from) * span, "notes": sorted(n["midi"] for n in ns), "kind": kind, "at": tt,
                    "beam": f"{staff}{beat // 2}" if kind == "e" else None, "up": staff == "B", "staff": staff})
    return out


def plan_staff(events, ytop, space):
    """Note positions the beams need before the notes are drawn."""
    ybass = ytop + 4 * space + space * 7.5
    for e in events:
        tr = e.get("staff", "T" if e["notes"][0] >= 60 else "B") == "T"
        e["_ys"] = [staff_y(m, ytop, ybass, space, tr) for m in e["notes"]]
        e["_y0"] = max(e["_ys"]) if e.get("up", True) else min(e["_ys"])
    return events


def title_mark(img, t, t0, y, size=200, sub=True, sub_t=None, under_t=None, sub_y=None):
    tf = font("Garamond-Italic-600", size)
    name = NAME
    tw = text_w(tf, name)
    x = (W - tw) / 2
    k = ease_out((t - t0) / 0.6)

    def dt(dd):
        dd.text((x, y), name, font=tf, fill=INK + (255,), anchor="ls")

    img = Image.alpha_composite(img.convert("RGBA"), reveal_layer((W, H), dt, k, soft=160))
    d = ImageDraw.Draw(img)
    if under_t is not None:
        pencil_line(d, x + tw * 0.06, y + size * 0.14, x + tw * 0.98, ease_out((t - under_t) / 0.45), width=6, seed=11)
    if sub:
        sf = font("Garamond-Italic-420", 48)
        s = "Learn the piano by playing it."
        a = int(255 * ease((t - (sub_t if sub_t is not None else t0 + 0.6)) / 0.4))
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(lay).text(((W - text_w(sf, s)) / 2, sub_y if sub_y is not None else y + size * 0.42), s, font=sf, fill=GRAPH + (a,))
        img = Image.alpha_composite(img, lay)
    return img.convert("RGB")


# title and end card share one layout: the name above, a grand staff writing what you hear, the line below
T_NAME_Y, T_STAFF_TOP, T_SPACE, T_SUB_Y = 352, 452, 22, 838


def scene_title(t, f):
    img = paper().copy()
    x0, x1 = 300, 1620
    span = x1 - x0 - 190
    evs = plan_staff(staff_events(0.0, 4.0, x0 + 160, span), T_STAFF_TOP, T_SPACE)
    img = draw_grand_staff(img, x0, x1, T_STAFF_TOP, T_SPACE, (t + 0.25) / 0.9, evs, t,
                           barlines=[(x0 + 160 + 0.5 * span - 26, 2.0), (x1 - 2, 3.75)], clef_k=(t + 0.1) / 0.5)
    if t >= 1.95:
        img = title_mark(img, t, 2.0, T_NAME_Y, size=200, sub=True, sub_t=2.5, under_t=3.0, sub_y=T_SUB_Y)
    return img


def scene_end(t, f):
    img = paper().copy()
    lt = t - 88.0
    x0, x1 = 820, 1100
    evs = [{"x": 950, "notes": sorted(n["midi"] for n in SONG["notes"] if n["t"] >= 88.0 and n["hand"] == "R"), "kind": "w", "at": 88.0, "staff": "T"},
           {"x": 950, "notes": sorted(n["midi"] for n in SONG["notes"] if n["t"] >= 88.0 and n["hand"] == "L"), "kind": "w", "at": 88.0, "staff": "B"}]
    img = draw_grand_staff(img, x0, x1, T_STAFF_TOP, T_SPACE, 1.0, evs, t, barlines=[(x1 - 8, 0), (x1, 0)], clef_k=1.0)
    img = title_mark(img, lt + 10, 9.4, T_NAME_Y, size=200, sub=True, sub_t=9.7, under_t=10.05, sub_y=T_SUB_Y)
    kf = font("Inter-600", 19)
    s = "ANY MIDI KEYBOARD   ·   IN THE BROWSER   ·   AN ALTERLAB PROJECT"
    a = int(255 * ease((lt - 0.35) / 0.4))
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_tracked(ImageDraw.Draw(lay), ((W - text_w(kf, s, 3.0)) / 2, 950), s, kf, GRAPH + (a,), 3.0)
    return Image.alpha_composite(img.convert("RGBA"), lay).convert("RGB")


# ---------------------------------------------------------------- shots
# cam: (cx, cy, zoom) at the shot's start and end, output-normalised. Times are film = song seconds.
KEYS = (0.5, 0.80)
SHOTS = [
    dict(a=0.0, b=4.0, kind="title"),
    dict(a=4.0, b=8.0, kind="sync", take="play_full", cam=((0.50, 0.70, 1.60), (0.50, 0.70, 1.46))),
    dict(a=8.0, b=12.0, kind="sync", take="play_full", cam=((0.5, 0.5, 1.0), (0.5, 0.5, 1.06))),
    dict(a=12.0, b=14.0, kind="sync", take="play_full", cam=((0.5, 0.11, 2.0), (0.52, 0.11, 2.0))),
    dict(a=14.0, b=16.0, kind="sync", take="play_full", cam=((0.34, 0.74, 1.8), (0.36, 0.74, 1.7))),
    dict(a=16.0, b=20.0, kind="sync", take="play_full", cam=((0.5, 0.52, 1.12), (0.5, 0.52, 1.0)), flash=True),
    dict(a=20.0, b=22.0, kind="sync", take="play_full", cam=((0.62, 0.70, 1.65), (0.60, 0.70, 1.6))),
    dict(a=22.0, b=24.0, kind="sync", take="play_full", cam=((0.48, 0.11, 2.0), (0.5, 0.11, 2.0))),
    # dynamic difficulty: the phrase that just went clean levels up (the banner lands at 24.5)
    dict(a=24.0, b=28.0, kind="sync", take="play_dd", cam=((0.5, 0.40, 1.32), (0.5, 0.40, 1.44))),
    dict(a=28.0, b=30.0, kind="sync", take="play_full", cam=((0.82, 0.12, 2.0), (0.82, 0.12, 1.9))),
    dict(a=30.0, b=32.0, kind="sync", take="play_full", cam=((0.5, 0.55, 1.3), (0.5, 0.5, 1.0))),
    # lessons, a bar each
    dict(a=32.0, b=34.0, kind="take", take="lessons", event="contents", off=0.8, cam=((0.36, 0.40, 1.22), (0.36, 0.38, 1.3))),
    dict(a=34.0, b=36.0, kind="take", take="lessons", event="lesson:keyboard:1", off=0.9, cam=((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))),
    dict(a=36.0, b=38.0, kind="take", take="lessons", event="lesson:staff:2", off=0.9, cam=((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))),
    dict(a=38.0, b=40.0, kind="take", take="lessons", event="lesson:chords:1", off=0.7, cam=((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))),
    dict(a=40.0, b=42.0, kind="take", take="lessons", event="lesson:dynamics:0", off=0.6, cam=((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))),
    dict(a=42.0, b=44.0, kind="take", take="lessons", event="lesson:piece-gymnopedie:0", off=0.6, cam=((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))),
    dict(a=44.0, b=46.0, kind="take", take="lessons", event="lesson:improv-first-solo:0", off=0.9, cam=((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))),
    dict(a=46.0, b=48.0, kind="take", take="lessons", event="lesson:piece-k545:1", off=0.9, cam=((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))),
    # repertoire on every beat, then a beat each on the jazz side
    *[dict(a=48.0 + i * 0.5, b=48.5 + i * 0.5, kind="take", take="songs", event=f"song:{sid}", off=0.45, cam=((0.76, 0.33, 2.05), (0.76, 0.33, 2.1)))
      for i, sid in enumerate(["bach-minuet-g", "fur-elise", "chopin-prelude-4", "satie-gymnopedie-1", "mozart-k545-1", "schumann-happy-farmer", "clementi-sonatina-36-1", "burgmuller-arabesque"])],
    *[dict(a=52.0 + i, b=53.0 + i, kind="take", take="songs", event=f"song:{sid}", off=0.45, cam=((0.76, 0.33, 2.02), (0.76, 0.33, 2.1)))
      for i, sid in enumerate(["chopin-nocturne-9-2", "bach-invention-1", "joplin-maple-leaf", "lanterns"])],
    # training games
    dict(a=56.0, b=57.5, kind="take", take="games", event="game:notehunt", off=11.4, cam=((0.5, 0.48, 1.42), (0.5, 0.48, 1.52))),
    dict(a=57.5, b=59.0, kind="take", take="games", event="game:chordsiege", off=11.2, cam=((0.5, 0.47, 1.3), (0.5, 0.47, 1.38))),
    dict(a=59.0, b=60.5, kind="take", take="games", event="game:updraft", off=10.2, cam=((0.5, 0.55, 1.3), (0.5, 0.55, 1.38))),
    dict(a=60.5, b=62.0, kind="take", take="games", event="game:scalerunner", off=5.0, cam=((0.5, 0.55, 1.3), (0.5, 0.55, 1.36))),
    dict(a=62.0, b=64.0, kind="take", take="games", event="game:echo", off=9.6, cam=((0.5, 0.45, 1.45), (0.5, 0.45, 1.52))),
    # breakdown: trade two bars with the band
    dict(a=64.0, b=68.0, kind="take", take="session", event="trade:answer:null", off=-2.0, cam=((0.5, 0.345, 1.5), (0.5, 0.345, 1.56))),
    dict(a=68.0, b=72.0, kind="take", take="session", event="trade:call:100", off=-0.5, cam=((0.5, 0.345, 1.52), (0.5, 0.345, 1.6))),
    # finale
    dict(a=72.0, b=76.0, kind="sync", take="play_full", cam=((0.5, 0.5, 1.2), (0.5, 0.5, 1.0)), flash=True),
    dict(a=76.0, b=77.0, kind="sync", take="play_full", cam=((0.42, 0.72, 1.7), (0.42, 0.72, 1.66))),
    dict(a=77.0, b=78.0, kind="sync", take="play_full", cam=((0.5, 0.11, 2.0), (0.5, 0.11, 1.96))),
    dict(a=78.0, b=79.0, kind="sync", take="play_full", cam=((0.62, 0.72, 1.7), (0.62, 0.72, 1.66))),
    dict(a=79.0, b=80.0, kind="sync", take="play_full", cam=((0.82, 0.12, 2.0), (0.82, 0.12, 1.95))),
    dict(a=80.0, b=84.0, kind="sync", take="play_full", cam=((0.5, 0.5, 1.0), (0.5, 0.52, 1.1))),
    dict(a=84.0, b=86.0, kind="sync", take="play_full", cam=((0.5, 0.70, 1.5), (0.5, 0.70, 1.62))),
    dict(a=86.0, b=88.0, kind="take", take="play_full", event="results", off=1.2, cam=((0.5, 0.5, 1.34), (0.5, 0.5, 1.4))),
    dict(a=88.0, b=90.0, kind="end"),
]

CAPTIONS = [
    dict(a=8.25, b=12.0, kicker="PLAY", title="Falling notes and the real score,\nin step."),
    dict(a=16.25, b=20.0, kicker="THE BAND", title="A band that follows you.", big=True, underline=(0, 2, 6)),
    dict(a=24.25, b=28.0, kicker="YOUR LEVEL", title="Each phrase grows\nas you play it clean."),
    dict(a=32.25, b=36.0, kicker="LESSONS", title="Twenty-one lessons,\nfrom the first key"),
    dict(a=44.25, b=48.0, kicker="LESSONS", title="to your first solo."),
    dict(a=48.0, b=56.0, kicker="REPERTOIRE", title="Bach to Joplin,\nfrom open scores."),
    dict(a=56.25, b=64.0, kicker="TRAINING", title="Five games for the eye,\nthe hands and the ear."),
    dict(a=64.25, b=72.0, kicker="IMPROVISE", title="The band plays two bars.\nYou answer."),
    dict(a=72.25, b=76.0, kicker="", title="Sit down. Play.", big=True, underline=(0, 10, 14)),
]


def resolve_events():
    """Derived events: the first trade score of the session take."""
    if not os.path.exists(os.path.join(TAKES, "session", "take.json")):
        return
    t = take("session")
    for e in t["all_events"]:
        if e["label"].startswith("trade:") and not e["label"].endswith(":null"):
            t["events"].setdefault("trade-score", e["wall"])
            break


def shot_at(t):
    for s in SHOTS:
        if s["a"] <= t < s["b"]:
            return s
    return SHOTS[-1]


def render(f):
    t = f / FPS
    s = shot_at(t)
    k = (t - s["a"]) / (s["b"] - s["a"])
    if s["kind"] == "title":
        img = scene_title(t, f)
    elif s["kind"] == "end":
        img = scene_end(t, f)
    else:
        c0, c1 = s["cam"]
        ke = ease(k)
        cam = tuple(lerp(a, b, ke) for a, b in zip(c0, c1))
        if s["kind"] == "sync":
            idx, _ = frame_for_song(s["take"], t)
        else:
            tk = take(s["take"])
            w0 = tk["events"][s["event"]] + s.get("off", 0)
            idx = frame_for_wall(s["take"], w0 + (t - s["a"]) * s.get("speed", 1.0))
        img = camera(load_src(s["take"], idx), *cam)
        if cam[2] > 1.45:
            img = img.filter(ImageFilter.UnsharpMask(1.1, 30, 2))
        if s.get("flash"):
            fk = (t - s["a"]) * FPS
            if fk < 3:
                img = Image.blend(img, Image.new("RGB", (W, H), PAPER_B), [0.85, 0.5, 0.2][int(fk)])
    for c in CAPTIONS:
        if c["a"] <= t < c["b"]:
            img = caption(img, c, t)
    img = finish(img, f)
    # fade from and to paper at the very ends
    if t < 0.12:
        img = Image.blend(Image.new("RGB", (W, H), PAPER), img, ease(t / 0.12))
    return img


def clamp_offsets():
    """A take shot must not run into the next event of its take (a lesson changing page, the next game starting):
    pull its start earlier when it would, never before the event itself plus 0.25 s."""
    for sh in SHOTS:
        if sh["kind"] != "take":
            continue
        tk = take(sh["take"])
        w = tk["events"][sh["event"]]
        nxt = [e["wall"] for e in tk["all_events"] if e["wall"] > w + 1e-6]
        if not nxt:
            continue
        dur = (sh["b"] - sh["a"]) * sh.get("speed", 1.0)
        # the capture starts a lesson 0.5 s before it marks it, so keep 0.6 s clear of the next mark
        limit = min(nxt) - 0.6 - dur - w
        if sh.get("off", 0) > limit:
            sh["off"] = max(0.25, limit)


def init():
    resolve_events()
    clamp_offsets()
    for x, y in zip(SHOTS, SHOTS[1:]):
        assert abs(x["b"] - y["a"]) < 1e-9, (x, y)
    assert SHOTS[0]["a"] == 0 and abs(SHOTS[-1]["b"] - TOTAL) < 1e-9


def _render_range(args):
    a, b = args
    init()
    d = os.path.join(OUT, "frames")
    for f in range(a, b):
        render(f).save(os.path.join(d, f"{f:05d}.jpg"), quality=95, subsampling=0)
    return b - a


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "frames"
    os.makedirs(OUT, exist_ok=True)
    if cmd == "codes":
        for n in sys.argv[2:] or ["play_full", "play_dd"]:
            build_codes(n)
    elif cmd == "preview":
        init()
        for x in sys.argv[2:]:
            render(int(round(float(x) * FPS))).save(os.path.join(OUT, f"preview_{x}.jpg"), quality=90)
    elif cmd == "sheet":
        init()
        ts = [(s["a"] + s["b"]) / 2 for s in SHOTS]
        cols = 6
        tw, th = 320, 180
        rows = (len(ts) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * tw, rows * (th + 22)), (30, 30, 30))
        dd = ImageDraw.Draw(sheet)
        for i, tt in enumerate(ts):
            im = render(int(tt * FPS)).resize((tw, th), Image.BILINEAR)
            x, y = (i % cols) * tw, (i // cols) * (th + 22)
            sheet.paste(im, (x, y + 22))
            dd.text((x + 4, y + 4), f"{SHOTS[i]['a']:.1f}-{SHOTS[i]['b']:.1f} {SHOTS[i].get('take', SHOTS[i]['kind'])}", fill=(255, 220, 0))
        sheet.save(os.path.join(OUT, "shots.jpg"), quality=88)
    elif cmd == "frames":
        a = int(sys.argv[2]) if len(sys.argv) > 2 else 0
        b = int(sys.argv[3]) if len(sys.argv) > 3 else NFR
        os.makedirs(os.path.join(OUT, "frames"), exist_ok=True)
        n = min(22, os.cpu_count() or 4)
        step = max(1, (b - a + n - 1) // n)
        # interleave in contiguous runs so each worker reuses its decoded source frames
        jobs = [(x, min(b, x + step)) for x in range(a, b, step)]
        with Pool(n) as p:
            done = sum(p.map(_render_range, jobs))
        print(f"rendered {done} frames")
