"""The hero set for the Cadenza launch film, built and rendered in Blender (Cycles, OptiX) from code.

A dark studio: a 61-key controller (C2 to C7, no brand) in front of a generic laptop (no logo) on a black floor with
soft reflections. The controller's keys play the film's music, note for note, from film/data/opening-night.json; the
laptop screen plays the app's Learn take at the same song time (film/hero/screen/NNNNN.jpg, one per film frame, made by
launch.py); the controller's little display shows the chord of the bar. Film time is song time; 30 fps.

blender -b --factory-startup --python scene.py -- [--shots A,B] [--frames a-b,c] [--samples 96] [--test] [--save]
  --test    one frame from the middle of each chosen shot, to out/test_<shot>.png
  --save    also write the .blend next to this file
Frames go to film/hero/out/NNNNN.png (frame = film frame). Frames already rendered are skipped.
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
FILM = os.path.dirname(HERE)
OUT = os.path.join(HERE, "out")
SCREEN = os.path.join(HERE, "screen")
DISPLAY = os.path.join(HERE, "display")
FPS = 30
SONG = json.load(open(os.path.join(FILM, "data", "rach-film.json"), encoding="utf-8"))

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


# ---------------------------------------------------------------- the shots (film seconds; camera per frame)
def ease(x):
    x = min(1.0, max(0.0, x))
    return 0.5 - 0.5 * math.cos(math.pi * x)


def lerp3(a, b, k):
    return Vector(a).lerp(Vector(b), k)


# keys front edge at y = 0, key tops at z = KZ; the laptop sits behind, its screen centre near (0, 0.645, 0.125)
SHOTS = {
    # extreme macro along the keys, a light sweeping across them; the prelude
    "A": dict(a=0.0, b=4.0, cam=((0.315, -0.165, 0.118), (0.275, -0.150, 0.112)), tgt=((0.115, 0.050, 0.050), (0.095, 0.050, 0.050)),
              lens=85, fstop=2.0, sweep=True),
    # from the wheels end, rising, the laptop glowing out of focus; the theme begins
    "B": dict(a=4.0, b=8.0, cam=((-0.64, -0.20, 0.075), (-0.56, -0.30, 0.19)), tgt=((-0.10, 0.08, 0.06), (0.0, 0.22, 0.10)), lens=50, fstop=2.8),
    # the hero: a slow arc, everything in view
    "C": dict(a=12.0, b=16.0, orbit=dict(c=(0.03, 0.28, 0.10), r=1.28, a0=-30, a1=-11, h=0.36), lens=55, fstop=5.6),
    # the screen, close, the controller soft in the foreground
    "D": dict(a=24.0, b=26.0, cam=((0.13, -0.16, 0.205), (0.07, -0.15, 0.200)), tgt=((0.0, 0.645, 0.125), (0.0, 0.645, 0.125)), lens=85, fstop=2.2),
    # low and central, octaves pumping in the foreground, the screen behind; the theme in octaves
    "E": dict(a=44.0, b=48.0, cam=((0.05, -0.33, 0.086), (0.04, -0.25, 0.094)), tgt=((0.04, 0.35, 0.13), (0.04, 0.35, 0.13)), lens=32, fstop=4.0,
              focus=((0.04, 0.05, 0.05), (0.04, 0.05, 0.05))),
    # the music box: along the top panel, knobs and pads, onto the high keys
    "F": dict(a=62.0, b=66.0, cam=((-0.24, -0.12, 0.24), (0.30, -0.14, 0.20)), tgt=((-0.22, 0.20, 0.075), (0.27, 0.06, 0.050)), lens=50, fstop=2.8),
    # the return: a dolly in on the pair
    "G": dict(a=68.0, b=72.0, cam=((0.56, -1.56, 0.56), (0.32, -0.86, 0.38)), tgt=((0.02, 0.30, 0.12), (0.02, 0.30, 0.12)), lens=45, fstop=5.6),
    # the cadence: pull back and rise, the light going down to black at 84 s
    "H": dict(a=76.0, b=84.0, cam=((0.0, -0.36, 0.56), (0.0, -1.95, 1.08)), tgt=((0.0, 0.18, 0.05), (0.0, 0.30, 0.10)), lens=40, fstop=8.0, dim=(83.0, 84.5)),
}
# the cut decides when each shot plays: launch.py prep writes the times (beats of the performance)
_times = os.path.join(HERE, "shots.json")
if os.path.exists(_times):
    for _k, (_a, _b) in json.load(open(_times)).items():
        if _k in SHOTS:
            SHOTS[_k]["a"], SHOTS[_k]["b"] = _a, _b
    SHOTS = {k: v for k, v in SHOTS.items() if k in json.load(open(_times))}
_disp = os.path.join(DISPLAY, "index.json")
DISPLAY_FILES = json.load(open(_disp, encoding="utf-8")) if os.path.exists(_disp) else {}


def shot_frames(s):
    return range(int(round(s["a"] * FPS)), int(round(s["b"] * FPS)))


def camera_at(s, t):
    k = (t - s["a"]) / (s["b"] - s["a"])
    ke = ease(k)
    if "orbit" in s:
        o = s["orbit"]
        ang = math.radians(o["a0"] + (o["a1"] - o["a0"]) * ke)
        c = Vector(o["c"])
        loc = c + Vector((math.sin(ang) * o["r"], -math.cos(ang) * o["r"], o["h"]))
        tgt = c
    else:
        loc = lerp3(*s["cam"], ke)
        tgt = lerp3(*s["tgt"], ke)
    focus = lerp3(*s["focus"], ke) if "focus" in s else tgt
    return loc, tgt, (focus - loc).length


# ---------------------------------------------------------------- scene helpers
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, base, rough, metal=0.0, coat=0.0, coat_rough=0.1, spec=0.5, sss=0.0, emit=None, emit_strength=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:  # noqa: BLE001  (always on in newer versions)
        pass
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*base, 1.0)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = coat_rough
    p.inputs["Specular IOR Level"].default_value = spec
    if sss:
        p.inputs["Subsurface Weight"].default_value = sss
        p.inputs["Subsurface Radius"].default_value = (0.004, 0.004, 0.003)
    if emit is not None:
        p.inputs["Emission Color"].default_value = (*emit, 1.0)
        p.inputs["Emission Strength"].default_value = emit_strength
    return m


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def smooth(me):
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))


def bevel(ob, width, segments=3, angle=35):
    mod = ob.modifiers.new("bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle)
    mod.harden_normals = True
    return mod


def box(name, size, loc, mat, bev=0.0015, segs=3, origin=(0, 0, 0), taper=None):
    """A box of `size` whose local origin sits at `origin` (in box-relative coordinates, metres from its centre)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        x, y, z = v.co
        if taper and z > 0:
            x *= taper[0]
            y = y * taper[1] + taper[2]
        v.co = Vector((x * size[0], y * size[1], z * size[2])) - Vector(origin)
    bm.to_mesh(me)
    bm.free()
    smooth(me)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    ob.data.materials.append(mat)
    if bev:
        bevel(ob, bev, segs)
    return ob


def rounded_slab(name, w, d, h, r, mat, loc, edge=0.0015, segs_corner=10):
    """A slab with rounded corners in plan (radius r) and a small bevel on its top and bottom edges."""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for i in range(segs_corner + 1):
            a = math.radians(a0 + 90 * i / segs_corner)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, 0)) for x, y in pts]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=(0, 0, h))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    smooth(me)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    ob.data.materials.append(mat)
    if edge:
        bevel(ob, edge, 3, angle=60)
    return ob


def cylinder(name, r, h, loc, mat, axis="Z", segs=48, bev=0.0008):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=h)
    bm.to_mesh(me)
    bm.free()
    smooth(me)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    if axis == "X":
        ob.rotation_euler = Euler((0, math.pi / 2, 0))
    ob.data.materials.append(mat)
    if bev:
        bevel(ob, bev, 2, angle=50)
    return ob


# ---------------------------------------------------------------- the controller
WW = 0.0235          # white key pitch
WGAP = 0.0011
WLEN = 0.148
KZ = 0.050           # white key top
BLEN = 0.094
BH = 0.0105          # black key height above the white tops
HINGE_Y = WLEN + 0.10
NWHITE = 36
LEFT = 0.090         # wheels section
RIGHT = 0.026
BODY_W = LEFT + NWHITE * WW + RIGHT
BX0 = -BODY_W / 2
KX0 = BX0 + LEFT
BODY_D = 0.272
PRESS = math.asin(0.0095 / (HINGE_Y))  # the front of a white key goes down 9.5 mm
WHITE_PC = [0, 2, 4, 5, 7, 9, 11]
BLACK_OFF = {1: -0.13, 3: 0.13, 6: -0.16, 8: 0.0, 10: 0.16}


def key_x(m):
    o = (m - 36) // 12
    pc = m % 12
    if pc in WHITE_PC:
        wi = o * 7 + WHITE_PC.index(pc)
        return KX0 + (wi + 0.5) * WW, False
    wi = o * 7 + WHITE_PC.index(pc - 1) + 1
    return KX0 + wi * WW + BLACK_OFF[pc] * WW, True


def build_controller(M):
    parts = {}
    # body: a low slab, a front lip under the keys, a top deck behind them
    # one shell: the low body, and flush on it the deck behind the keys and the cheeks at either end
    rounded_slab("body", BODY_W, BODY_D + 0.012, 0.041, 0.010, M["body"], (0, BODY_D / 2 - 0.006, 0.0), edge=0.002)
    box("deck", (BODY_W, BODY_D - WLEN + 0.006, 0.027), (0, WLEN + (BODY_D - WLEN) / 2 - 0.003, 0.0535), M["deck"], bev=0.003)
    box("cheek_l", (LEFT, WLEN + 0.018, 0.027), (BX0 + LEFT / 2, WLEN / 2 - 0.006, 0.0535), M["deck"], bev=0.003)
    box("cheek_r", (RIGHT, WLEN + 0.018, 0.027), (-BX0 - RIGHT / 2, WLEN / 2 - 0.006, 0.0535), M["deck"], bev=0.003)
    # a red felt strip behind the keys, the way pianos have one
    box("felt", (NWHITE * WW, 0.005, 0.006), (KX0 + NWHITE * WW / 2, WLEN - 0.009, KZ + 0.003), M["redfelt"], bev=0.0005)
    keys = {}
    for m in range(36, 97):
        x, black = key_x(m)
        if not black:
            ob = box(f"key{m}", (WW - WGAP, WLEN, 0.019), (x, HINGE_Y, KZ), M["white"], bev=0.0009,
                     origin=(0, HINGE_Y - WLEN / 2, 0.0095))
        else:
            ob = box(f"key{m}", (0.0135, BLEN, 0.022), (x, HINGE_Y, KZ), M["black"], bev=0.0012,
                     origin=(0, HINGE_Y - (WLEN - BLEN / 2), 0.022 / 2 - BH), taper=(0.88, 0.97, 0.0015))
        keys[m] = ob
    # wheels in their wells, left of the keys
    for i, wx in enumerate((BX0 + 0.027, BX0 + 0.060)):
        box(f"well{i}", (0.022, 0.072, 0.004), (wx, 0.070, 0.067), M["well"], bev=0.0015)
        cylinder(f"wheel{i}", 0.026, 0.0135, (wx, 0.070, 0.052), M["rubber"], axis="X", segs=64, bev=0.0012)
    # top panel: a small display, buttons, eight knobs, eight pads
    yp = WLEN + (BODY_D - WLEN) / 2 - 0.004
    top = 0.067
    disp = box("display", (0.074, 0.026, 0.0012), (BX0 + 0.058, yp, top + 0.0004), M["glass"], bev=0.0004)
    parts["display"] = disp
    scr = bpy.data.meshes.new("display_img")
    w, h = 0.066, 0.0185
    scr.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    uv = scr.uv_layers.new()
    for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = c
    so = link(bpy.data.objects.new("display_img", scr))
    so.location = (BX0 + 0.058, yp, top + 0.0011)
    so.data.materials.append(M["display"])
    for i in range(4):
        box(f"btn{i}", (0.012, 0.008, 0.003), (BX0 + 0.030 + i * 0.019, yp - 0.030, top + 0.0012), M["button"], bev=0.0012)
    for i in range(8):
        kx = -0.255 + i * 0.047
        cylinder(f"knob{i}", 0.0115, 0.017, (kx, yp + 0.004, top + 0.0085), M["rubber"], segs=56, bev=0.0012)
        cylinder(f"cap{i}", 0.0092, 0.0022, (kx, yp + 0.004, top + 0.0172), M["alu"], segs=56, bev=0.0006)
        box(f"dot{i}", (0.0012, 0.0045, 0.0004), (kx, yp + 0.0095, top + 0.0185), M["white"], bev=0)
    for i in range(8):
        px = 0.135 + i * 0.039
        box(f"pad{i}", (0.031, 0.031, 0.004), (px, yp + 0.002, top + 0.002), M["pad"], bev=0.0028, segs=4)
    return keys, parts


# ---------------------------------------------------------------- the laptop
LAP_W, LAP_D, LAP_H = 0.345, 0.236, 0.0155
LAP_Y = 0.385
LID_H, LID_T = 0.226, 0.0055
LID_TILT = math.radians(-14)
SCR_W, SCR_H = 0.323, 0.323 * 9 / 16


def build_laptop(M):
    rounded_slab("lap_base", LAP_W, LAP_D, LAP_H, 0.011, M["alu_dark"], (0, LAP_Y + LAP_D / 2, 0.0), edge=0.0022)
    # the keyboard well and its keys
    box("lap_well", (0.285, 0.108, 0.0008), (0, LAP_Y + LAP_D - 0.020 - 0.054, LAP_H - 0.0002), M["well"], bev=0)
    me = bpy.data.meshes.new("lap_keys")
    bm = bmesh.new()
    kw, gap = 0.0165, 0.0026
    rows = [(14, 0), (14, 0), (13, 0.006), (12, 0.010)]
    for r, (n, inset) in enumerate(rows):
        for i in range(n):
            x0 = -0.140 + inset + i * (kw + gap)
            if x0 + kw > 0.141:
                continue
            y0 = LAP_Y + LAP_D - 0.030 - r * (kw + gap)
            geom = bmesh.ops.create_cube(bm, size=1.0)
            for v in geom["verts"]:
                v.co = Vector((x0 + kw / 2 + v.co.x * kw, y0 - kw / 2 + v.co.y * kw, LAP_H + 0.0004 + v.co.z * 0.0012))
    # the space bar row
    geom = bmesh.ops.create_cube(bm, size=1.0)
    for v in geom["verts"]:
        v.co = Vector((v.co.x * 0.095, LAP_Y + LAP_D - 0.030 - 4 * (kw + gap) - kw / 2 + v.co.y * kw, LAP_H + 0.0004 + v.co.z * 0.0012))
    bm.to_mesh(me)
    bm.free()
    ko = link(bpy.data.objects.new("lap_keys", me))
    ko.data.materials.append(M["lap_key"])
    bevel(ko, 0.0012, 2)
    box("trackpad", (0.120, 0.072, 0.0006), (0, LAP_Y + 0.048, LAP_H + 0.0001), M["trackpad"], bev=0.0012)
    # the lid, hinged at the back of the base: a rounded slab stood up behind the hinge line, its face toward -y
    hinge = Vector((0, LAP_Y + LAP_D - 0.004, LAP_H - 0.002))
    pivot = link(bpy.data.objects.new("lid_pivot", None))
    pivot.location = hinge
    pivot.rotation_euler = Euler((LID_TILT, 0, 0))
    lid = rounded_slab("lid", LAP_W, LID_H, LID_T, 0.008, M["alu_dark"], (0, 0, 0), edge=0.0012, segs_corner=8)
    lid.parent = pivot
    lid.rotation_euler = Euler((math.pi / 2, 0, 0))
    lid.location = (0, LID_T, LID_H / 2)
    bez = box("bezel", (LAP_W - 0.005, 0.0006, LID_H - 0.005), (0, -0.0003, LID_H / 2), M["bezel"], bev=0.0012)
    bez.parent = pivot
    me = bpy.data.meshes.new("screen")
    me.from_pydata([(-SCR_W / 2, 0, -SCR_H / 2), (SCR_W / 2, 0, -SCR_H / 2), (SCR_W / 2, 0, SCR_H / 2), (-SCR_W / 2, 0, SCR_H / 2)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = c
    scr = link(bpy.data.objects.new("screen", me))
    scr.parent = pivot
    scr.location = (0, -0.0008, LID_H / 2 + 0.006)
    scr.data.materials.append(M["screen"])
    # a thin hinge barrel
    cylinder("hinge", 0.0042, LAP_W - 0.07, (0, hinge.y, hinge.z + 0.002), M["alu_dark"], axis="X", segs=32, bev=0.0005)
    return scr


# ---------------------------------------------------------------- materials, lights, world, render
def build_materials():
    M = {}
    M["body"] = material("body", (0.018, 0.018, 0.020), 0.55, spec=0.4)
    M["deck"] = material("deck", (0.020, 0.020, 0.022), 0.55, spec=0.35)
    M["redfelt"] = material("redfelt", (0.10, 0.012, 0.010), 0.95, spec=0.2)
    M["white"] = material("white", (0.80, 0.785, 0.75), 0.30, coat=0.25, coat_rough=0.12, sss=0.08)
    M["black"] = material("black", (0.008, 0.008, 0.009), 0.50, spec=0.3)
    M["rubber"] = material("rubber", (0.016, 0.016, 0.017), 0.62, spec=0.35)
    M["well"] = material("well", (0.006, 0.006, 0.007), 0.7)
    M["alu"] = material("alu", (0.72, 0.72, 0.74), 0.26, metal=1.0)
    M["alu_dark"] = material("alu_dark", (0.20, 0.205, 0.215), 0.30, metal=1.0)
    M["pad"] = material("pad", (0.045, 0.045, 0.048), 0.78, spec=0.3)
    M["button"] = material("button", (0.03, 0.03, 0.032), 0.45)
    M["glass"] = material("glass", (0.004, 0.004, 0.005), 0.05, coat=1.0, coat_rough=0.03)
    M["bezel"] = material("bezel", (0.004, 0.004, 0.005), 0.06, coat=1.0, coat_rough=0.02)
    M["lap_key"] = material("lap_key", (0.012, 0.012, 0.013), 0.5)
    M["trackpad"] = material("trackpad", (0.17, 0.175, 0.185), 0.22, metal=0.9)
    M["floor"] = material("floor", (0.0075, 0.0075, 0.008), 0.30, spec=0.5)
    # the screen: black glass that reflects the room, with the app's picture emitted under it
    scr = material("screen", (0.0, 0.0, 0.0), 0.07, spec=0.5)
    nt = scr.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = "img"
    tex.interpolation = "Cubic"
    p = nt.nodes.get("Principled BSDF")
    nt.links.new(tex.outputs["Color"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = 1.25
    M["screen"] = scr
    disp = material("display", (0.0, 0.0, 0.0), 0.1)
    nt = disp.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.name = "img"
    p = nt.nodes.get("Principled BSDF")
    nt.links.new(tex.outputs["Color"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = 2.2
    M["display"] = disp
    return M


def area(name, size, loc, rot, energy, color=(1, 1, 1), spread=180):
    L = bpy.data.lights.new(name, "AREA")
    L.shape = "RECTANGLE"
    L.size, L.size_y = size
    L.energy = energy
    L.color = color
    L.spread = math.radians(spread)
    ob = link(bpy.data.objects.new(name, L))
    ob.location = loc
    ob.rotation_euler = Euler([math.radians(r) for r in rot])
    return ob


def build_lights():
    """Energies in watts. A 1 m softbox of a few watts puts about 2 W/m2 on the keys: the white keys sit just under
    white, the black ones near black with the softbox's highlight on them, the floor black with a soft pool."""
    L = {}
    # the top softbox, a little in front: the gradient along the white keys
    L["top"] = area("top", (1.6, 0.9), (0.0, 0.05, 1.05), (12, 0, 0), 7.0, (1.0, 0.97, 0.93), spread=70)
    # the rim, high behind: edges of keys, knobs and the lid
    L["rim"] = area("rim", (1.8, 0.35), (0.0, 1.25, 0.85), (-58, 0, 0), 12.0, (1.0, 0.90, 0.78), spread=60)
    # two low strips at the sides: a line of light down every edge
    L["left"] = area("left", (0.06, 1.4), (-1.05, 0.25, 0.22), (0, -78, 0), 2.6, (0.90, 0.95, 1.0), spread=50)
    L["right"] = area("right", (0.06, 1.4), (1.05, 0.25, 0.22), (0, 78, 0), 2.6, (1.0, 0.96, 0.90), spread=50)
    # a faint cool fill from the camera side, so the blacks keep their shape
    L["fill"] = area("fill", (1.2, 0.6), (0.2, -1.4, 0.45), (78, 0, 0), 0.5, (0.85, 0.92, 1.0))
    # the sweep of the opening shot: a narrow strip that crosses the keys
    L["sweep"] = area("sweep", (0.025, 0.9), (0.6, 0.06, 0.28), (0, 0, 0), 0, (1.0, 0.95, 0.88), spread=40)
    return L


def build_world():
    w = bpy.data.worlds.new("void")
    bpy.context.scene.world = w
    try:
        w.use_nodes = True
    except Exception:  # noqa: BLE001
        pass
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.0025, 0.0025, 0.003, 1)
    bg.inputs["Strength"].default_value = 1.0


def setup_render(samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dev
            prefs.refresh_devices()
            gpus = [d for d in prefs.devices if d.type == dev]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == dev
                break
        except Exception:  # noqa: BLE001
            continue
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.015
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPTIX"
    except Exception:  # noqa: BLE001
        pass
    sc.cycles.max_bounces = 8
    sc.cycles.glossy_bounces = 4
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 0.6
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
    sc.render.resolution_percentage = 100
    sc.render.fps = FPS
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = 0.5
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_depth = "16"
    sc.view_settings.view_transform = "AgX"
    for look in ("AgX - Medium High Contrast", "Medium High Contrast"):
        try:
            sc.view_settings.look = look
            break
        except Exception:  # noqa: BLE001
            continue
    sc.view_settings.exposure = 0.0


# ---------------------------------------------------------------- the music on the keys
def animate_keys(keys):
    by_key = {}
    for n in SONG["notes"]:
        by_key.setdefault(n["midi"], []).append((n["t"], n["t"] + n["dur"]))
    count = 0
    for m, ob in keys.items():
        ob.rotation_mode = "XYZ"
        evs = sorted(by_key.get(m, []))
        if not evs:
            continue
        ang = PRESS if m in WHITE_KEYS else PRESS * 1.05
        kf = []  # (time, angle)
        for i, (on, off) in enumerate(evs):
            nxt = evs[i + 1][0] if i + 1 < len(evs) else 1e9
            down0 = on - 0.032
            if kf and down0 <= kf[-1][0] + 1e-3:
                down0 = kf[-1][0] + 0.004
            kf.append((down0, 0.0 if not kf or kf[-1][1] == 0.0 else kf[-1][1]))
            kf.append((on, ang))
            up_at = max(on + 0.04, min(off, nxt - 0.08))
            kf.append((up_at, ang))
            up_end = min(up_at + 0.065, nxt - 0.036)
            if up_end > up_at + 0.01:
                kf.append((up_end, 0.0))
            else:
                kf.append((up_at + 0.012, ang * 0.55))
        for t, v in kf:
            ob.rotation_euler.x = v
            ob.keyframe_insert("rotation_euler", index=0, frame=t * FPS)
            count += 1
    return count


WHITE_KEYS = {m for m in range(36, 97) if m % 12 in WHITE_PC}


def chord_at(t):
    name = None
    for c in SONG["chords"]:
        if c["t"] <= t + 1e-6:
            name = c["name"]
    return name or SONG["chords"][0]["name"]


# ---------------------------------------------------------------- build and render
def build(samples):
    clear()
    setup_render(samples)
    build_world()
    M = build_materials()
    floor = box("floor", (12, 12, 0.01), (0, 2.0, -0.005), M["floor"], bev=0)
    keys, parts = build_controller(M)
    screen = build_laptop(M)
    lights = build_lights()
    n = animate_keys(keys)
    cam_data = bpy.data.cameras.new("cam")
    cam = link(bpy.data.objects.new("cam", cam_data))
    cam_data.sensor_width = 36
    cam_data.dof.use_dof = True
    cam_data.clip_start = 0.01
    bpy.context.scene.camera = cam
    print(f"scene built: {len(keys)} keys, {n} key frames")
    return dict(cam=cam, lights=lights, M=M, screen=screen)


BASE_ENERGY = {}


def set_frame(S, f):
    sc = bpy.context.scene
    t = f / FPS
    shot = next((s for s in SHOTS.values() if s["a"] <= t < s["b"]), None)
    sc.frame_set(f)
    loc, tgt, fd = camera_at(shot, t)
    cam = S["cam"]
    cam.location = loc
    cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = shot["lens"]
    cam.data.dof.focus_distance = fd
    cam.data.dof.aperture_fstop = shot["fstop"]
    # the opening light sweep
    sw = S["lights"]["sweep"]
    if shot.get("sweep"):
        k = (t - shot["a"]) / (shot["b"] - shot["a"])
        sw.location = (0.62 - 1.0 * ease(k), 0.06, 0.26)
        sw.data.energy = 0.9 * math.sin(math.pi * min(1, k * 1.15)) ** 0.6
    else:
        sw.data.energy = 0
    # the opening comes up from black; the last shot goes down to it
    dim = 1.0
    if shot.get("sweep"):
        dim = ease(t / 1.2) * 0.75 + 0.25 * ease(t / 3.0)
    if "dim" in shot:
        a, b = shot["dim"]
        dim = 1 - ease((t - a) / (b - a))
    for name, ob in S["lights"].items():
        if name == "sweep":
            continue
        BASE_ENERGY.setdefault(name, ob.data.energy)
        ob.data.energy = BASE_ENERGY[name] * dim
    p = S["M"]["screen"].node_tree.nodes.get("Principled BSDF")
    p.inputs["Emission Strength"].default_value = 1.25 * (dim if "dim" in shot else 1.0)
    # the app on the screen, the chord on the display
    img_path = os.path.join(SCREEN, f"{f:05d}.jpg")
    node = S["M"]["screen"].node_tree.nodes.get("img")
    if os.path.exists(img_path):
        if node.image is None:
            node.image = bpy.data.images.load(img_path)
        else:
            node.image.filepath = img_path
            node.image.reload()
    dnode = S["M"]["display"].node_tree.nodes.get("img")
    dpath = os.path.join(DISPLAY, DISPLAY_FILES.get(chord_at(t), "none.png"))
    if os.path.exists(dpath):
        img = bpy.data.images.get(os.path.basename(dpath)) or bpy.data.images.load(dpath)
        dnode.image = img
    dp = S["M"]["display"].node_tree.nodes.get("Principled BSDF")
    dp.inputs["Emission Strength"].default_value = 2.2 * dim


def parse_frames(spec):
    out = []
    for part in spec.split(","):
        if "-" in part:
            a, b = part.split("-")
            out += list(range(int(a), int(b) + 1))
        elif part:
            out.append(int(part))
    return out


def main():
    samples = int(arg("--samples", "96"))
    names = arg("--shots", ",".join(SHOTS)).split(",")
    S = build(samples)
    if "--save" in argv:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "hero.blend"))
    os.makedirs(OUT, exist_ok=True)
    sc = bpy.context.scene
    if "--test" in argv:
        for n in names:
            s = SHOTS[n]
            fr = list(shot_frames(s))
            for f in (fr[len(fr) // 2],) if "--many" not in argv else (fr[0], fr[len(fr) // 2], fr[-1]):
                set_frame(S, f)
                sc.render.filepath = os.path.join(OUT, f"test_{n}_{f:05d}.png")
                t0 = time.time()
                bpy.ops.render.render(write_still=True)
                print(f"test {n} frame {f}: {time.time() - t0:.1f} s")
        return
    frames = parse_frames(arg("--frames")) if arg("--frames") else [f for n in names for f in shot_frames(SHOTS[n])]
    t_all = time.time()
    done = 0
    for f in frames:
        path = os.path.join(OUT, f"{f:05d}.png")
        if os.path.exists(path):
            continue
        set_frame(S, f)
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        done += 1
        if done % 20 == 0:
            print(f"rendered {done} frames, {(time.time() - t_all) / done:.2f} s a frame, last {f}", flush=True)
    print(f"rendered {done} frames in {time.time() - t_all:.0f} s")


main()
