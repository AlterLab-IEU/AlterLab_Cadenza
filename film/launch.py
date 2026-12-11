"""Cadenza launch film, 90 s at 30 fps, cut on the beats of its own music: Rachmaninoff's Prelude in C-sharp minor,
Op. 3 No. 2, played with rubato on the Salamander grand and edited to 90 s at bar lines (perform.py writes the
performance and its beat map, data/rach-film.json). Film time is performance time, so every cut sits on a beat.

Three kinds of picture: the hero set rendered in Blender (hero/scene.py, frames in hero/out), the app itself full frame
(Learn shots show the take frame whose song clock matches the film, so the notes on screen land with the notes you
hear; the app plays the same performance as a hidden song), and headlines on black. The cut, the cards and the
screens and timings of the hero set all come from this file.

python launch.py prep              screens for the hero set (hero/screen), the display's chord names (hero/display)
                                   and the hero shot times (hero/shots.json)
python launch.py preview t1 t2 ... single frames to out/launch_preview_<t>.jpg
python launch.py sheet             one frame per shot to out/launch_shots.jpg
python launch.py frames [a b]      frames a..b (default all) to out/launch_frames/ (parallel)
"""
import hashlib
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

import render as R
from render import FPS, H, W, camera, ease, ease_out, font, frame_for_song, frame_for_wall, load_src, take, text_w

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "out")
HERO = os.path.join(ROOT, "hero")
FRAMES = os.path.join(OUT, "launch_frames")
SOUNDTRACK = os.path.join(OUT, "launch_soundtrack.wav")
TOTAL = 90.0
NFR = int(TOTAL * FPS)
NAME = "Cadenza"
PERF = json.load(open(os.path.join(ROOT, "data", "rach-film.json"), encoding="utf-8"))
SONG = PERF

BLACK = (0, 0, 0)
WHITE = (245, 245, 247)
GREY = (161, 161, 166)
GREY_D = (110, 110, 116)
GREY_DD = (82, 82, 88)


# ---------------------------------------------------------------- the beat map
def snap(t):
    """A cut lands on the frame nearest its beat: the note is then within half a frame of the picture change."""
    return round(t * FPS) / FPS


BEATS = [b["t"] for b in PERF["beats"]]
BARS = {b["bar"]: b["t"] for b in PERF["bars"]}
GRID = sorted({snap(t) for t in BEATS} | {TOTAL})


def B(bar, beat=0):
    """The frame time of beat `beat` (0-based) of score bar `bar` in the edited performance."""
    t0 = BARS[bar]
    i = min(range(len(BEATS)), key=lambda k: abs(BEATS[k] - t0))
    return snap(BEATS[i + beat])


def barbeat(t):
    """Score bar and beat of a film time, for the cut sheet: "45.3" is bar 45, beat 3."""
    tol = 0.5 / FPS + 1e-3  # a cut snapped to its frame may sit up to half a frame before its beat
    bar = max((b for b in PERF["bars"] if b["t"] <= t + tol), key=lambda b: b["t"])
    i0 = min(range(len(BEATS)), key=lambda k: abs(BEATS[k] - bar["t"]))
    i = max(k for k in range(len(BEATS)) if BEATS[k] <= t + tol)
    return f"{bar['bar']}.{i - i0 + 1}"


# ---------------------------------------------------------------- the cut
LESSON_CAM = ((0.5, 0.31, 1.46), (0.5, 0.31, 1.54))
WIDE = ((0.5, 0.5, 1.0), (0.5, 0.52, 1.08))
STAFF = ((0.40, 0.11, 2.0), (0.60, 0.11, 2.0))
SHOTS = [
    # the bells: three strokes, three pictures
    dict(a=B(0), b=B(0, 1), kind="hero", shot="A"),
    dict(a=B(0, 1), b=B(1), kind="hero", shot="B"),
    dict(a=B(1), b=B(2), kind="hero", shot="C"),
    # the chorale: the title, then the app, quietly
    dict(a=B(2), b=B(3), kind="card", card="title"),
    dict(a=B(3), b=B(3, 2), kind="card", text="Falling notes. Real notation."),
    dict(a=B(3, 2), b=B(4), kind="sync", take="play_full", cam=WIDE),
    dict(a=B(4), b=B(5), kind="sync", take="play_full", cam=STAFF),
    dict(a=B(5), b=B(5, 2), kind="take", take="songs", event="song:rach", off=0.3, cam=((0.74, 0.40, 1.55), (0.74, 0.40, 1.68))),
    dict(a=B(5, 2), b=B(13), kind="take", take="songs", event="search", off=-0.1, cam=((0.28, 0.36, 1.6), (0.28, 0.38, 1.66))),
    # into the storm: difficulty that follows you
    dict(a=B(13), b=B(13, 2), kind="card", text="It meets you at your level."),
    dict(a=B(13, 2), b=B(14), kind="sync", take="play_dd", cam=((0.30, 0.86, 2.1), (0.38, 0.86, 2.1))),
    dict(a=B(14), b=B(15), kind="sync", take="play_dd", cam=WIDE),
    dict(a=B(15), b=B(16), kind="sync", take="play_full", cam=((0.5, 0.64, 1.6), (0.5, 0.64, 1.52))),
    dict(a=B(16), b=B(17), kind="hero", shot="D"),
    dict(a=B(17), b=B(31), kind="sync", take="play_full", cam=((0.5, 0.42, 1.25), (0.5, 0.44, 1.18))),
    # agitato, ff: the games, a bar each
    dict(a=B(31), b=B(32), kind="card", text="Train your eye, hands and ear."),
    dict(a=B(32), b=B(33), kind="take", take="games", event="game:notehunt", off=11.4, cam=((0.5, 0.48, 1.42), (0.5, 0.48, 1.52))),
    dict(a=B(33), b=B(34), kind="take", take="games", event="game:chordsiege", off=11.2, cam=((0.5, 0.47, 1.3), (0.5, 0.47, 1.38))),
    dict(a=B(34), b=B(35), kind="take", take="games", event="game:updraft", off=10.2, cam=((0.5, 0.55, 1.3), (0.5, 0.55, 1.38))),
    dict(a=B(35), b=B(36), kind="take", take="games", event="game:echo", off=9.6, cam=((0.5, 0.40, 1.45), (0.5, 0.40, 1.52))),
    # the cascade: the course, then the band
    dict(a=B(36), b=B(37), kind="card", text="From the very first key."),
    dict(a=B(37), b=B(38), kind="take", take="lessons", event="lesson:keyboard:1", off=0.9, cam=LESSON_CAM),
    dict(a=B(38), b=B(39), kind="take", take="lessons", event="lesson:staff:2", off=0.9, cam=LESSON_CAM),
    dict(a=B(39), b=B(40), kind="take", take="lessons", event="lesson:chords:1", off=0.7, cam=LESSON_CAM),
    dict(a=B(40), b=B(41), kind="card", text="Then play with a band."),
    dict(a=B(41), b=B(42), kind="take", take="session", event="trade:answer:null", off=-1.2, cam=((0.5, 0.345, 1.5), (0.5, 0.345, 1.56))),
    dict(a=B(42), b=B(43), kind="take", take="session", event="trade:call:100", off=-0.4, cam=((0.5, 0.345, 1.52), (0.5, 0.345, 1.6))),
    # the summit and the bells, fff: the set and the app at full size
    dict(a=B(43), b=B(44), kind="hero", shot="E"),
    dict(a=B(44), b=B(44, 2), kind="sync", take="play_full", cam=((0.5, 0.5, 1.12), (0.5, 0.5, 1.0))),
    dict(a=B(44, 2), b=B(45), kind="hero", shot="F"),
    dict(a=B(45), b=B(45, 2), kind="sync", take="play_full", cam=((0.5, 0.5, 1.0), (0.5, 0.5, 1.06))),
    dict(a=B(45, 2), b=B(52), kind="sync", take="play_full", cam=((0.55, 0.11, 2.0), (0.45, 0.11, 2.0))),
    dict(a=B(52), b=B(52, 2), kind="hero", shot="G"),
    dict(a=B(52, 2), b=B(53), kind="card", text="Any MIDI keyboard.\nRight in your browser."),
    # dying away: a week of practice, the last notes on the highway
    dict(a=B(53), b=B(54), kind="take", take="home", event="home", off=0.5, cam=((0.71, 0.30, 1.72), (0.71, 0.30, 1.86))),
    dict(a=B(54), b=B(54, 2), kind="sync", take="play_full", cam=((0.5, 0.52, 1.08), (0.5, 0.5, 1.0))),
    dict(a=B(54, 2), b=B(60), kind="sync", take="play_full", cam=((0.5, 0.64, 1.5), (0.5, 0.64, 1.62))),
    # the last chord: pull back into the dark, then the name
    dict(a=B(60), b=B(61, 1), kind="hero", shot="H"),
    dict(a=B(61, 1), b=TOTAL, kind="card", card="end"),
]
HERO_SHOTS = {s["shot"]: (s["a"], s["b"]) for s in SHOTS if s["kind"] == "hero"}


def shot_at(t):
    for s in SHOTS:
        if s["a"] <= t < s["b"]:
            return s
    return SHOTS[-1]


# ---------------------------------------------------------------- type
def blur_in(img, draw_fn, t, t0, dur=0.55, rise=14, max_blur=10.0):
    """Text that arrives the way Apple's does: out of a soft blur, rising a few pixels, fading up."""
    k = ease_out((t - t0) / dur)
    if k <= 0:
        return img
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(lay), int(round(rise * (1 - k))))
    if k < 1:
        lay = lay.filter(ImageFilter.GaussianBlur(max_blur * (1 - k) ** 1.6))
        a = np.array(lay.getchannel("A"), np.float32) * k
        lay.putalpha(Image.fromarray(a.astype(np.uint8), "L"))
    return Image.alpha_composite(img.convert("RGBA"), lay).convert("RGB")


def tracked(d, xy, s, fnt, fill, track):
    x, y = xy
    for ch in s:
        d.text((x, y), ch, font=fnt, fill=fill)
        x += fnt.getlength(ch) + track


def tracked_w(fnt, s, track):
    return sum(fnt.getlength(ch) for ch in s) + track * (len(s) - 1)


def headline(img, s, t, t0):
    f = font("Inter-600", 88)
    tr = -2.2
    lines = s.split("\n")
    lh = 104
    y0 = H / 2 - 60 - (len(lines) - 1) * lh / 2

    def dr(d, dy):
        for i, ln in enumerate(lines):
            w = tracked_w(f, ln, tr)
            tracked(d, ((W - w) / 2, y0 + i * lh + dy), ln, f, WHITE + (255,), tr)

    return blur_in(img, dr, t, t0)


def wordmark(img, t, t0, y, size=230):
    f = font("Garamond-Italic-600", size)
    w = text_w(f, NAME)

    def dr(d, dy):
        d.text(((W - w) / 2, y + dy), NAME, font=f, fill=WHITE + (255,), anchor="ls")

    return blur_in(img, dr, t, t0, dur=0.8, rise=18, max_blur=14)


def line(img, s, t, t0, y, size=44, color=GREY, face="Inter-500", track=-0.4):
    f = font(face, size)
    w = tracked_w(f, s, track)

    def dr(d, dy):
        tracked(d, ((W - w) / 2, y + dy), s, f, color + (255,), track)

    return blur_in(img, dr, t, t0, dur=0.6, rise=8, max_blur=6)


def card(s, t):
    img = Image.new("RGB", (W, H), BLACK)
    if s.get("card") == "title":
        img = wordmark(img, t, s["a"] + 0.05, 560)
        img = line(img, "Learn the piano by playing it.", t, s["a"] + 1.5, 628)
    elif s.get("card") == "end":
        a = s["a"]
        img = wordmark(img, t, a + 0.1, 540)
        img = line(img, "A piano stage by AlterLab.", t, a + 1.0, 606)
        img = line(img, "LESSONS   ·   SONGS   ·   TRAINING   ·   SESSION", t, a + 1.8, 700, size=17, color=GREY_D, face="Inter-600", track=3.2)
        img = line(img, "Music: Sergei Rachmaninoff, Prelude in C-sharp minor, Op. 3 No. 2, edited to 90 seconds. Notes from the Mutopia Project "
                   "edition typeset by Petro Kostandy (CC BY-SA 4.0).", t, a + 2.3, 990, size=15, color=GREY_DD, face="Inter-400", track=0.2)
        img = line(img, "Played on the Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0).", t, a + 2.3, 1016, size=15, color=GREY_DD,
                   face="Inter-400", track=0.2)
        if t > 89.1:
            img = Image.blend(img, Image.new("RGB", (W, H), BLACK), ease((t - 89.1) / 0.9))
    else:
        img = headline(img, s["text"], t, s["a"] + 0.06)
    return img


# ---------------------------------------------------------------- finishing
def finish(img, f, kind):
    """A whisper of grain on everything; the hero set also keeps a soft vignette."""
    g = R.grain(f % 6)
    amt = 0.18 if kind == "sync" or kind == "take" else 0.28
    img = Image.blend(img, ImageChops.overlay(img, Image.merge("RGB", (g, g, g))), amt)
    if kind == "hero":
        v = R.vignette()
        img = ImageChops.multiply(img, Image.merge("RGB", (v, v, v)))
    return img


def bloom(im, threshold=0.78, amount=0.16):
    """A soft glow off the brightest things on the set (the screen, the caps, the edge lights), the way a lens does."""
    a = np.asarray(im, np.float32) / 255.0
    hi = np.clip((a.max(axis=2) - threshold) / (1 - threshold), 0, 1)[..., None] * a
    small = Image.fromarray((hi * 255).astype(np.uint8)).resize((W // 4, H // 4), Image.BILINEAR).filter(ImageFilter.GaussianBlur(9))
    glow = np.asarray(small.resize((W, H), Image.BILINEAR), np.float32) / 255.0
    return Image.fromarray((np.clip(a + amount * glow, 0, 1) * 255 + 0.5).astype(np.uint8))


def hero_frame(f):
    p = os.path.join(HERO, "out", f"{f:05d}.png")
    if os.path.exists(p):
        im = Image.open(p).convert("RGB")
        im = im if im.size == (W, H) else im.resize((W, H), Image.LANCZOS)
        return bloom(im)
    # a placeholder while the set renders: a dark frame with the shot named, so the cut can be checked
    im = Image.new("RGB", (W, H), (14, 14, 16))
    ImageDraw.Draw(im).text((60, 60), f"hero {shot_at(f / FPS)['shot']}  frame {f}", font=font("Inter-500", 36), fill=(90, 90, 96))
    return im


def render(f):
    t = f / FPS
    s = shot_at(t)
    k = (t - s["a"]) / (s["b"] - s["a"])
    if s["kind"] == "card":
        img = card(s, t)
    elif s["kind"] == "hero":
        img = hero_frame(f)
    else:
        c0, c1 = s["cam"]
        cam = tuple(a + (b - a) * ease(k) for a, b in zip(c0, c1))
        if s["kind"] == "sync":
            idx, _ = frame_for_song(s["take"], t)
        else:
            tk = take(s["take"])
            w0 = tk["events"][s["event"]] + s.get("off", 0)
            idx = frame_for_wall(s["take"], w0 + (t - s["a"]))
        img = camera(load_src(s["take"], idx), *cam)
        if cam[2] > 1.45:
            img = img.filter(ImageFilter.UnsharpMask(1.1, 30, 2))
    img = finish(img, f, s["kind"])
    if t < 0.6:
        img = Image.blend(Image.new("RGB", (W, H), BLACK), img, ease(t / 0.6))
    return img


# ---------------------------------------------------------------- prep for the hero set
def chord_at(t):
    name = SONG["chords"][0]["name"]
    for c in SONG["chords"]:
        if c["t"] <= t + 1e-6:
            name = c["name"]
    return name


def display_file(name):
    """The display's picture for a chord: named by a hash, since chord names carry sharps and double sharps."""
    return hashlib.md5(name.encode("utf-8")).hexdigest()[:12] + ".png"


ACC = {"\u266f": "\ue262", "\u266d": "\ue260", "\u266e": "\ue261", "\U0001d12a": "\ue263", "\U0001d12b": "\ue264"}


def chord_draw(d, x, y, name, size, fill):
    """A chord name, letters in Inter and accidentals in Bravura (SMuFL), left-aligned at x, centred on y."""
    f = font("Inter-600", size)
    fb = font("Bravura", int(size * 1.15))
    for ch in name:
        if ch in ACC:
            g = ACC[ch]
            d.text((x + 3, y - size * 0.16), g, font=fb, fill=fill, anchor="lm")
            x += fb.getlength(g) + 6
        else:
            d.text((x, y), ch, font=f, fill=fill, anchor="lm")
            x += f.getlength(ch)
    return x


def prep():
    os.makedirs(os.path.join(HERO, "screen"), exist_ok=True)
    os.makedirs(os.path.join(HERO, "display"), exist_ok=True)
    # the controller's display: the chord of the moment, white on black, a hairline under it
    names = sorted({c["name"] for c in SONG["chords"]})
    for name in names:
        im = Image.new("RGB", (512, 144), (0, 0, 0))
        d = ImageDraw.Draw(im)
        size = 70 if len(name) <= 5 else 56
        chord_draw(d, 40, 70, name, size, (236, 236, 236))
        d.rectangle((40, 116, 472, 118), fill=(60, 60, 60))
        im.save(os.path.join(HERO, "display", display_file(name)))
    json.dump({n: display_file(n) for n in names}, open(os.path.join(HERO, "display", "index.json"), "w", encoding="utf-8"), ensure_ascii=False)
    json.dump({k: [a, b] for k, (a, b) in HERO_SHOTS.items()}, open(os.path.join(HERO, "shots.json"), "w"))
    # the laptop's screen: the Learn take at the same song time, for every frame of the hero set
    jobs = [f for a, b in HERO_SHOTS.values() for f in range(int(round(a * FPS)), int(round(b * FPS)))]
    with Pool(min(20, os.cpu_count() or 4)) as p:
        n = sum(p.map(_screen, jobs, chunksize=30))
    print(f"hero screens: {n} frames; display: {len(names)} chords; shots: {HERO_SHOTS}")


def _screen(f):
    idx, _ = frame_for_song("play_full", f / FPS)
    im = load_src("play_full", idx).resize((1920, 1080), Image.LANCZOS)
    im.save(os.path.join(HERO, "screen", f"{f:05d}.jpg"), quality=92)
    return 1


# ---------------------------------------------------------------- entry points
def init():
    R.resolve_events()
    for sh in SHOTS:
        if sh["kind"] == "take" and sh["event"] not in take(sh["take"])["events"]:
            # a run-dependent mark (a trade's score) may not recur in a new take: use the first of its kind
            evs = take(sh["take"])["events"]
            kind = sh["event"].rsplit(":", 1)[0]
            alt = next((k for k in evs if k.startswith(kind)), None) or next(k for k in evs if k.split(":")[0] == kind.split(":")[0])
            print(f"launch: {sh['take']} has no {sh['event']}, using {alt}")
            sh["event"] = alt
    for sh in SHOTS:
        if sh["kind"] == "take":
            R.SHOTS = [sh]
            R.clamp_offsets()
    for x, y in zip(SHOTS, SHOTS[1:]):
        assert abs(x["b"] - y["a"]) < 1e-9, (x, y)
    assert SHOTS[0]["a"] == 0 and abs(SHOTS[-1]["b"] - TOTAL) < 1e-9
    for s in SHOTS:
        assert any(abs(s["a"] - g) < 1e-9 for g in GRID), s
        assert s["b"] - s["a"] >= 0.9, s


def _render_range(args):
    a, b = args
    init()
    for f in range(a, b):
        render(f).save(os.path.join(FRAMES, f"{f:05d}.jpg"), quality=95, subsampling=0)
    return b - a


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "frames"
    os.makedirs(OUT, exist_ok=True)
    if cmd == "prep":
        prep()
    elif cmd == "preview":
        init()
        for x in sys.argv[2:]:
            render(int(round(float(x) * FPS))).save(os.path.join(OUT, f"launch_preview_{x}.jpg"), quality=90)
    elif cmd == "sheet":
        init()
        ts = [(s["a"] + s["b"]) / 2 for s in SHOTS]
        cols, tw, th = 6, 320, 180
        rows = (len(ts) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * tw, rows * (th + 22)), (30, 30, 30))
        dd = ImageDraw.Draw(sheet)
        for i, tt in enumerate(ts):
            im = render(int(tt * FPS)).resize((tw, th), Image.BILINEAR)
            x, y = (i % cols) * tw, (i // cols) * (th + 22)
            sheet.paste(im, (x, y + 22))
            lab = SHOTS[i].get("shot") or SHOTS[i].get("take") or SHOTS[i].get("text", SHOTS[i].get("card", ""))[:24]
            dd.text((x + 4, y + 4), f"{SHOTS[i]['a']:.1f}-{SHOTS[i]['b']:.1f} {SHOTS[i]['kind']} {lab}", fill=(255, 220, 0))
        sheet.save(os.path.join(OUT, "launch_shots.jpg"), quality=88)
    elif cmd == "frames":
        a = int(sys.argv[2]) if len(sys.argv) > 2 else 0
        b = int(sys.argv[3]) if len(sys.argv) > 3 else NFR
        os.makedirs(FRAMES, exist_ok=True)
        n = min(22, os.cpu_count() or 4)
        step = max(1, (b - a + n - 1) // n)
        jobs = [(x, min(b, x + step)) for x in range(a, b, step)]
        with Pool(n) as p:
            done = sum(p.map(_render_range, jobs))
        print(f"rendered {done} frames")
