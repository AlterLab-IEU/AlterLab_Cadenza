"""A performance of Rachmaninoff's Prelude in C-sharp minor, Op. 3 No. 2, edited to 90 seconds for the launch film.

The notes are the Mutopia score the app teaches (scripts/scores/rach-prelude-3-2.ly, CC BY-SA 4.0). What a score does
not say is played here the way a pianist would: a tempo that breathes inside each phrase and broadens into the big
arrivals, dynamics read from the printed marks with the melody voiced above the chords, big chords rolled from the
bottom, the top note a little ahead in the quiet chorale, the pedal changed with the harmony, and a little human
unevenness. The edit joins whole bars where the music itself repeats, so every join is one the piece already makes.

python perform.py
  -> film/data/rach-film.json                  every note (octave doublings included) in seconds, for the soundtrack and
                                               the hero set; beats, bars, sections, pedal
  -> src/music/data/rach-prelude-film.ts       the same performance for the app (hidden song), notes on a 61-key
                                               keyboard as the library version has them, on a beat-by-beat tempo map
"""
import importlib.util
import json
import math
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("import_score", ROOT / "scripts" / "import-score.py")
imp = importlib.util.module_from_spec(spec)
sys.modules["import_score"] = imp
spec.loader.exec_module(imp)
PIECE = next(p for p in imp.PIECES if p.id == "rach-prelude-3-2")

# ---------------------------------------------------------------- the edit: printed bars, in order
# (first bar, last bar, section name). Bar 0 is the two-beat pickup. Joins: 5 -> 13 (bar 13 repeats bar 2's chords over
# the low C sharp), 17 -> 31 (bar 30 is bar 17 an octave up), 45 -> 52 (bar 45 is bar 51), 54 -> 60 (both over C sharp).
EDIT = [
    (0, 1, "The bells"),
    (2, 5, "Chorale"),
    (13, 13, "Into the storm"),
    (14, 17, "Agitato"),
    (31, 34, "Agitato, ff"),
    (35, 42, "Cascade"),
    (43, 44, "The summit"),
    (45, 45, "The bells, fff"),
    (52, 52, "The bells, fff, again"),
    (53, 54, "Dying away"),
    (60, 61, "The last chord"),
]

# ---------------------------------------------------------------- tempo and dynamics by printed bar
# (from bar, to bar, quarter-note bpm at the start, at the end, dynamic level 0..1 at start, at end)
SHAPE = [
    (0, 0, 50, 50, 0.86, 0.86),     # the bells, ff
    (1, 1, 50, 42, 0.90, 0.90),     # the low C sharp, let ring
    (2, 5, 60, 58, 0.30, 0.34),     # ppp chorale
    (13, 13, 60, 54, 0.32, 0.36),   # into the Agitato
    (14, 17, 168, 164, 0.54, 0.52),  # mf
    (31, 34, 170, 176, 0.72, 0.86),  # ff, cresc.
    (35, 40, 172, 166, 0.90, 0.92),  # fff
    (41, 42, 160, 140, 0.92, 0.95),  # broadening into the summit
    (43, 44, 56, 50, 0.98, 0.96),   # sfff
    (45, 46, 54, 54, 0.95, 0.95),   # fff pesante
    (52, 52, 54, 54, 0.94, 0.92),
    (53, 54, 56, 48, 0.80, 0.45),   # dim.
    (60, 60, 48, 44, 0.30, 0.26),   # ppp
    (61, 61, 40, 40, 0.32, 0.32),
]
FILM = 90.0  # the last chord is held (the fermata, pedal down) until the film ends


def shape_at(bar, frac):
    for a, b, t0, t1, d0, d1 in SHAPE:
        if a <= bar <= b:
            k = ((bar - a) + frac) / (b - a + 1)
            return t0 + (t1 - t0) * k, d0 + (d1 - d0) * k
    raise KeyError(bar)


def bar_q(k):
    """Source quarter where printed bar k starts (the pickup, bar 0, is the two quarters before bar 1)."""
    return 0.0 if k == 0 else 2.0 + 4.0 * (k - 1)


def bar_len(k):
    return 2.0 if k == 0 else 4.0


# ---------------------------------------------------------------- the score
def load_score():
    td = tempfile.mkdtemp()
    mid = imp.render(PIECE, Path(td))
    R, L = imp.read_midi(mid)
    notes = []
    for hand, tr in (("R", R), ("L", L)):
        for q, m, d, v in tr:
            if imp.on_grid(q):
                notes.append({"q": q, "midi": m, "d": d, "hand": hand})
    # unison voices (the four-staff climax writes some notes twice): keep the longest
    best = {}
    for n in notes:
        k = (round(n["q"], 4), n["midi"])
        if k not in best or n["d"] > best[k]["d"]:
            best[k] = n
    return sorted(best.values(), key=lambda n: (n["q"], n["midi"]))


# ---------------------------------------------------------------- build the performance
def perform(score, seed=7):
    rnd = random.Random(seed)
    out = []          # notes in edit quarters, with velocity and micro-timing in seconds
    tempo = []        # [edit quarter, bpm] per beat
    bars = []         # edit quarter of each bar start
    sections = []
    eq = 0.0          # edit position in quarters
    for si, (first, last, name) in enumerate(EDIT):
        # a join is only where the edit skips bars; where the next section follows on, ties and the pedal carry over
        joined = si + 1 < len(EDIT) and EDIT[si + 1][0] != last + 1
        sections.append({"name": name, "q": eq, "join": si > 0 and EDIT[si - 1][1] + 1 != first})
        for k in range(first, last + 1):
            q0, ln = bar_q(k), bar_len(k)
            bars.append({"q": eq, "bar": k})
            # one tempo per beat, with a phrase arc: a little forward in the middle of each two-bar phrase, a breath at
            # its end, and the shape's own accelerando or ritardando across the section
            for beat in range(int(ln)):
                frac = (beat + 0.5) / ln
                bpm, _ = shape_at(k, frac)
                phase = (((k - first) % 2) * ln + beat + 0.5) / (2 * ln)
                arc = 0.035 * math.sin(math.pi * phase) - (0.06 if (k - first) % 2 == 1 and beat == int(ln) - 1 else 0.0)
                if k == last and beat == int(ln) - 1 and (first, last) != EDIT[-1][:2] and (first, last) != (45, 45):
                    arc -= 0.05  # each section ends on a breath before the next
                tempo.append([eq + beat, bpm * (1 + arc)])
            for n in score:
                if q0 - 1e-6 <= n["q"] < q0 + ln - 1e-6:
                    rel = n["q"] - q0
                    _, dyn = shape_at(k, rel / ln)
                    d = min(n["d"], q0 + ln - n["q"]) if (k == last and joined) else n["d"]
                    out.append({**n, "eq": eq + rel, "ed": d, "dyn": dyn, "bar": k})
            eq += ln
    end_q = eq
    # the last chord: held through the fermata
    last_on = max(n["eq"] for n in out)
    return out, tempo, bars, sections, end_q, last_on, rnd


def seconds_fn(tempo):
    """Quarters to seconds through the beat-by-beat tempo map (the same integration the app's SongBuilder does)."""
    tm = sorted(tempo)

    def sec(q):
        t = 0.0
        for i, (q0, bpm) in enumerate(tm):
            q1 = tm[i + 1][0] if i + 1 < len(tm) else math.inf
            if q <= q0:
                break
            t += (min(q, q1) - q0) * 60.0 / bpm
            if q <= q1:
                break
        return t

    def spq(q):
        bpm = tm[0][1]
        for q0, b in tm:
            if q0 <= q + 1e-9:
                bpm = b
        return 60.0 / bpm

    return sec, spq


def voice(out, rnd):
    """Velocities from the dynamic level, the top of each chord sung out, the bass of the bells weighted, a little
    unevenness; chords rolled when they are wider than a hand, the melody a hair early in the quiet chorale."""
    groups = {}
    for n in out:
        groups.setdefault((round(n["eq"], 4), n["hand"]), []).append(n)
    for (q, hand), g in groups.items():
        g.sort(key=lambda n: n["midi"])
        span = g[-1]["midi"] - g[0]["midi"]
        for i, n in enumerate(g):
            base = 22 + 100 * n["dyn"]
            if hand == "R" and i == len(g) - 1 and len(g) > 1:
                base += 9          # the top voice
            elif hand == "R" and len(g) > 1:
                base -= 6          # inner voices
            if hand == "L" and i == 0:
                base += 5          # the bass
            n["vel"] = int(max(24, min(126, round(base + rnd.gauss(0, 2.5)))))
            # micro-timing in seconds: roll big chords from the bottom, the melody 10 ms early when it is quiet
            off = rnd.gauss(0, 0.004)
            if span > 15 and len(g) >= 3:
                off += i * min(0.022, 0.09 / len(g))
            elif hand == "R" and i == len(g) - 1 and n["dyn"] < 0.5 and len(g) > 1:
                off -= 0.010
            n["off"] = off
    return out


def pedal_points(notes_sec):
    """Change the pedal where the harmony changes: at every new bass note, and on beats where the chord changes."""
    pts = []
    by_time = {}
    for n in notes_sec:
        by_time.setdefault(round(n["t0"], 2), []).append(n)
    last_pcs = None
    last_bass = None
    for t in sorted(by_time):
        g = by_time[t]
        pcs = frozenset(n["midi"] % 12 for n in g)
        bass = min(n["midi"] for n in g)
        new_bass = bass < 52 and bass != last_bass
        changed = last_pcs is not None and len(pcs) >= 3 and len(pcs ^ last_pcs) >= 2
        if not pts or ((new_bass or changed) and t - pts[-1] > 0.2):
            pts.append(t)
        if bass < 52:
            last_bass = bass
        if len(pcs) >= 3:
            last_pcs = pcs
    return pts


def main():
    score = load_score()
    out, tempo, bars, sections, end_q, last_on, rnd = perform(score)
    voice(out, rnd)
    sec, spq = seconds_fn(tempo)
    # the fermata: the last beat's tempo stretched so the final chord rings for FINAL_RING seconds
    final_q = max(n["eq"] for n in out)
    ring = FILM - sec(final_q)
    tempo = [t for t in tempo if t[0] < final_q - 1e-9] + [[final_q, 60.0 * (end_q - final_q) / ring]]
    sec, spq = seconds_fn(tempo)
    for n in out:
        n["t0"] = sec(n["eq"]) + n["off"]
        n["t1"] = sec(n["eq"] + n["ed"])
        n["q_app"] = n["eq"] + n["off"] / spq(n["eq"])
    duration = sec(end_q)
    pts = pedal_points([n for n in out])
    pts = [p for p in pts if p < duration - 0.5]
    pedal = []
    for i, p in enumerate(pts):
        down = p + 0.07
        up = pts[i + 1] + 0.02 if i + 1 < len(pts) else duration
        if up > down + 0.05:
            pedal.append([round(down, 4), round(up, 4)])
    # the edit joins: the pedal is lifted at every join so nothing from before rings into it
    joins = [sec(s["q"]) for s in sections[1:] if s["join"]]
    for j in joins:
        for p in pedal:
            if p[0] < j < p[1]:
                p[1] = round(j + 0.01, 4)
    beats = [{"t": round(sec(q), 5), "q": q} for q in range(int(end_q) + 1)]
    bar_t = [{"t": round(sec(b["q"]), 5), "bar": b["bar"]} for b in bars]
    film = {
        "id": "rach-prelude-film",
        "title": "Prelude in C-sharp minor",
        "duration": round(duration, 4),
        "notes": [{"t": round(n["t0"], 5), "midi": n["midi"], "dur": round(max(0.05, n["t1"] - n["t0"]), 5), "vel": n["vel"], "hand": n["hand"]}
                  for n in sorted(out, key=lambda n: (n["t0"], n["midi"]))],
        "pedal": pedal,
        "beats": beats,
        "bars": bar_t,
        "sections": [{"name": s["name"], "t": round(sec(s["q"]), 4)} for s in sections],
        "chords": [],
    }
    (ROOT / "film" / "data" / "rach-film.json").write_text(json.dumps(film), encoding="utf-8")

    # the app's copy: as the library version teaches it (octave doublings below C2 left out), on the performance's
    # tempo map so the highway, the staff and the film's sound move together
    have = {(round(n["eq"], 4), n["midi"], n["hand"]) for n in out}
    app_notes = [n for n in out if not (n["midi"] < 36 and (round(n["eq"], 4), n["midi"] + 12, n["hand"]) in have)]
    rows = sorted(([round(n["q_app"], 5), n["midi"], round(n["ed"] * 0.97, 5), n["vel"], n["hand"]] for n in app_notes), key=lambda r: (r[0], r[1]))
    phrases = []
    for i, s in enumerate(sections):
        q1 = sections[i + 1]["q"] if i + 1 < len(sections) else end_q
        phrases.append([s["name"], f"f{i}", round(s["q"], 5), round(q1, 5)])
    data = {
        "id": "rach-prelude-film",
        "title": "Prelude in C-sharp minor",
        "composer": "Sergei Rachmaninoff",
        "credit": "Op. 3 No. 2 (1892), the launch film's 90-second edit, played with rubato. Notes: Mutopia Project, typeset by "
                  "Petro Kostandy, CC BY-SA 4.0, and this note data is shared under the same licence.",
        "category": "classical",
        "stars": 5,
        "description": "The film's performance of the Prelude: the bells, the chorale, the Agitato, the summit and the last chord.",
        "bpm": 60,
        "meter": {"num": 4, "den": 4},
        "keyName": "C-sharp minor",
        "hidden": True,
        "source": {"name": "Mutopia Project: rach-prelude-op3-no2", "typesetter": "Petro Kostandy", "edition": "Not stated",
                   "licence": "CC BY-SA 4.0", "checked": "The library version's notes; the edit, tempo, dynamics and voicing are film/perform.py's.", "fixes": []},
        "tempos": [[round(q, 5), round(b, 4)] for q, b in sorted(tempo)],
        "phrases": phrases,
        "notes": rows,
    }
    ts = imp.to_ts(data).replace("// Generated by scripts/import-score.py from a Mutopia Project LilyPond source. Do not edit by hand:\n// change the piece in the script and run it again.",
                                 "// Generated by film/perform.py: the launch film's performance of the Prelude. Do not edit by hand.")
    # to_ts writes only the head keys it knows; tempos and hidden ride in the head
    (ROOT / "src" / "music" / "data" / "rach-prelude-film.ts").write_text(ts, encoding="utf-8")
    secs = [s["t"] for s in film["sections"]]
    print(f"performance: {len(film['notes'])} notes ({len(rows)} in the app), {len(pedal)} pedals, {duration:.2f} s; last chord at {sec(final_q):.2f} s")
    print("sections: " + ", ".join(f"{s['name']} {s['t']:.1f}" for s in film["sections"]))


if __name__ == "__main__":
    main()
