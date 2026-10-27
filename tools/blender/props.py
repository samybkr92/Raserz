"""Hero props for the real-city tracks, modelled in Blender and exported as GLB.

Run headless:
  blender -b --python tools/blender/props.py -- OUT_DIR [PREVIEW_DIR] [names...]

Models (Y-up GLB, metres, origin at the base):
  palm, palm_b, fishing_boat_{blue,green,red,white}, rowboat, ferry, lamp_ornate, container,
  port_crane, spectator_cheer, spectator_stand, maqam_echahid
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/hero'
PREVIEW = argv[1] if len(argv) > 1 and not argv[1].isidentifier() else None
ONLY = [a for a in argv[2 if PREVIEW else 1:]]


# ---------------------------------------------------------------- helpers
sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Mesh, lin, material, reset  # noqa: E402,F401
from bmeshkit import export as _export  # noqa: E402


def export(name: str) -> None:
    _export(name, OUT, PREVIEW)


def wanted(name: str) -> bool:
    return not ONLY or any(name.startswith(o) for o in ONLY)


# ---------------------------------------------------------------- palm
def palm(name: str, height: float, seed: int, fronds: int = 17, n_seg: int = 26, leaf_every: int = 1) -> None:
    reset()
    rnd = random.Random(seed)
    trunk_m = material('trunk', 0x8b6b4e, 0.95, vcol=True)
    frond_m = material('frond', 0x5a8a2a, 0.75, double=True, vcol=True)
    M = Mesh(name)
    bend = rnd.uniform(0.5, 1.7)
    side = rnd.uniform(0, math.tau)
    bdir = Vector((math.cos(side), math.sin(side), 0))

    def spine(t):
        return bdir * bend * t * t + Vector((0, 0, height * t))
    rings, seg = 30, 10
    rows = []
    for k in range(rings + 1):
        t = k / rings
        r = 0.3 * (1 - 0.3 * t) * (1.1 if k % 2 else 0.94) + (0.12 * (1 - t) ** 6)
        c = spine(t)
        rows.append([c + Vector((math.cos(a) * r, math.sin(a) * r, 0)) for a in [math.tau * i / seg for i in range(seg)]])

    def tcol(k, i):
        v = 0.82 if k % 2 else 1.0
        return (0.36 * v, 0.27 * v, 0.19 * v, 1)
    M.grid(rows, trunk_m, colors=tcol, cap_end=True)
    crown = spine(1.0)
    # Crown boot: a bulb of old frond bases.
    M.sphere(crown + Vector((0, 0, -0.25)), 0.55, trunk_m, seg=10, rings=6, color=(0.34, 0.27, 0.16, 1), scale=(1, 1, 1.25))
    for j in range(fronds):
        az = math.tau * j / fronds + rnd.uniform(-0.15, 0.15)
        tier = j % 3
        elev = [0.95, 0.45, -0.05][tier] + rnd.uniform(-0.15, 0.15)
        L = rnd.uniform(3.6, 4.8) * (height / 12) ** 0.3
        droop = [0.9, 1.6, 2.2][tier] * L / 4
        d0 = Vector((math.cos(az) * math.cos(elev), math.sin(az) * math.cos(elev), math.sin(elev)))
        n = n_seg
        pts = [crown + d0 * L * (s / n) - Vector((0, 0, droop * (s / n) ** 2)) for s in range(n + 1)]
        side_v = Vector((-math.sin(az), math.cos(az), 0))
        # Rachis (stem) as a thin tapered tube, leaflets as narrow drooping blades on both sides.
        for s in range(n):
            w0, w1 = 0.06 * (1 - s / n) + 0.015, 0.06 * (1 - (s + 1) / n) + 0.015
            M.face([pts[s] - side_v * w0, pts[s] + side_v * w0, pts[s + 1] + side_v * w1, pts[s + 1] - side_v * w1], frond_m, (0.3, 0.42, 0.14, 1))
        base = (0.2, 0.36, 0.08) if tier == 0 else (0.16, 0.3, 0.07)
        tipc = (0.48, 0.66, 0.16)
        for s in range(2, n + 1, leaf_every):
            t = s / n
            fwd = (pts[min(s + 1, n)] - pts[s - 1]).normalized()
            up = fwd.cross(side_v).normalized()
            ln = 1.25 * math.sin(math.pi * min(0.08 + t * 0.95, 1.0)) ** 0.7 * (L / 4.2) + 0.1
            for sg in (1, -1):
                d = (side_v * sg * 0.78 + fwd * 0.55 - up * 0.45).normalized()
                a = pts[s]
                tip = a + d * ln - Vector((0, 0, 0.18 * ln))
                wv = fwd * 0.07
                cA = (*[base[q] + (tipc[q] - base[q]) * t * 0.6 for q in range(3)], 1)
                M.face([a - wv, a + wv, tip], frond_m, cA)
    # A few hanging dry fronds under the crown.
    for j in range(5):
        az = rnd.uniform(0, math.tau)
        top = crown + Vector((0, 0, -0.3))
        tip = top + Vector((math.cos(az) * 0.6, math.sin(az) * 0.6, -1.8))
        side_v = Vector((-math.sin(az), math.cos(az), 0)) * 0.35
        M.face([top + side_v, top - side_v, tip], frond_m, (0.62, 0.48, 0.28, 1))
    M.build(smooth_angle=60)
    export(name)


# ---------------------------------------------------------------- other trees
def blob(M, c, r, m, rnd, color, squash=1.0, detail=2):
    """Lumpy foliage clump: an icosphere with jittered vertices."""
    import bmesh as _bm
    tmp = _bm.new()
    _bm.ops.create_icosphere(tmp, subdivisions=detail, radius=r)
    for v in tmp.verts:
        n = v.co.normalized()
        v.co = Vector(c) + Vector((v.co.x, v.co.y, v.co.z * squash)) * (1 + rnd.uniform(-0.12, 0.12))
    for f in tmp.faces:
        M.face([v.co.copy() for v in f.verts], m, (color[0] * rnd.uniform(0.85, 1.1), color[1] * rnd.uniform(0.85, 1.1), color[2] * rnd.uniform(0.85, 1.05), 1))
    tmp.free()


def broad_tree(name: str, height: float, seed: int, leaf=(0.3, 0.52, 0.18), blobs: int = 7, detail: int = 2) -> None:
    reset()
    rnd = random.Random(seed)
    bark = material('bark', 0x7a6a58, 0.9, vcol=True)
    leaves = material('leaves', 0x5a8a3a, 0.8, vcol=True)
    M = Mesh(name)
    trunk_h = height * 0.42
    M.cyl((0, 0, 0), (0, 0, trunk_h), 0.32, 0.22, bark, seg=9, color=(0.55, 0.48, 0.4, 1))
    for k in range(3):
        a = math.tau * k / 3 + rnd.uniform(-0.3, 0.3)
        end = Vector((math.cos(a) * height * 0.18, math.sin(a) * height * 0.18, trunk_h + height * 0.22))
        M.cyl((0, 0, trunk_h * 0.9), end, 0.16, 0.08, bark, seg=7, color=(0.55, 0.48, 0.4, 1))
    for k in range(blobs):
        a = rnd.uniform(0, math.tau)
        rr = rnd.uniform(0, height * 0.2) * (1 if blobs > 3 else 0.5)
        c = (math.cos(a) * rr, math.sin(a) * rr, trunk_h + height * rnd.uniform(0.2, 0.45))
        blob(M, c, height * rnd.uniform(0.17, 0.24) * (1 if blobs > 3 else 1.35), leaves, rnd, leaf, squash=0.8, detail=detail)
    M.build(smooth_angle=70)
    export(name)


def pine_tree(name: str, height: float, seed: int) -> None:
    reset()
    rnd = random.Random(seed)
    bark = material('bark', 0x5a4434, 0.9, vcol=True)
    needles = material('needles', 0x2f5a34, 0.85, vcol=True)
    M = Mesh(name)
    M.cyl((0, 0, 0), (0, 0, height * 0.95), 0.25, 0.05, bark, seg=8, color=(0.4, 0.3, 0.22, 1))
    tiers = 6
    for k in range(tiers):
        t = k / tiers
        z0 = height * (0.2 + 0.75 * t)
        r = height * 0.26 * (1 - t) + 0.4
        seg = 10
        ring = [Vector((math.cos(math.tau * i / seg) * r * rnd.uniform(0.85, 1.1), math.sin(math.tau * i / seg) * r * rnd.uniform(0.85, 1.1), z0 - 0.3)) for i in range(seg)]
        tip = Vector((0, 0, z0 + height * 0.2))
        g = (0.17 + 0.04 * t, 0.36 + 0.06 * t, 0.2, 1)
        for i in range(seg):
            M.face([ring[i], ring[(i + 1) % seg], tip], needles, g)
        M.face(ring[::-1], needles, (0.1, 0.22, 0.12, 1))
    M.build(smooth_angle=50)
    export(name)


def cypress(name: str, height: float, seed: int, detail: int = 2) -> None:
    reset()
    rnd = random.Random(seed)
    leaves = material('leaves', 0x2f5a30, 0.85, vcol=True)
    bark = material('bark', 0x5a4434, 0.9, vcol=True)
    M = Mesh(name)
    M.cyl((0, 0, 0), (0, 0, 1.2), 0.18, 0.16, bark, seg=7, color=(0.4, 0.3, 0.22, 1))
    for k in range(5):
        z = 1.0 + k * height * 0.17
        r = 0.95 * math.sin(math.pi * (0.25 + 0.7 * (k + 0.5) / 5)) + 0.15
        blob(M, (rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1), z + height * 0.08), r, leaves, rnd, (0.17, 0.34, 0.16), squash=2.0, detail=detail)
    M.build(smooth_angle=70)
    export(name)


def acacia(name: str, height: float, seed: int, detail: int = 2) -> None:
    reset()
    rnd = random.Random(seed)
    bark = material('bark', 0x6a5040, 0.9, vcol=True)
    leaves = material('leaves', 0x7a8a3a, 0.85, vcol=True)
    M = Mesh(name)
    M.cyl((0, 0, 0), (0.3, 0, height * 0.5), 0.22, 0.15, bark, seg=8, color=(0.45, 0.34, 0.26, 1))
    for k in range(4):
        a = math.tau * k / 4 + rnd.uniform(-0.3, 0.3)
        M.cyl((0.3, 0, height * 0.5), (math.cos(a) * height * 0.3, math.sin(a) * height * 0.3, height * 0.82), 0.12, 0.06, bark, seg=6, color=(0.45, 0.34, 0.26, 1))
    for k in range(7):
        a = rnd.uniform(0, math.tau)
        rr = rnd.uniform(0, height * 0.32)
        blob(M, (math.cos(a) * rr, math.sin(a) * rr, height * 0.88), height * 0.2, leaves, rnd, (0.45, 0.52, 0.2), squash=0.35, detail=detail)
    M.build(smooth_angle=70)
    export(name)


# ---------------------------------------------------------------- fishing boat
def fishing_boat(name: str, hull: int, stripe: int) -> None:
    reset()
    L, B, H, D = 10.0, 1.8, 1.3, 0.9
    hull_m = material('hull', hull, 0.45)
    anti_m = material('antifouling', 0xb8322a, 0.6)
    stripe_m = material('stripe', stripe, 0.45)
    white_m = material('white', 0xf3f1ea, 0.5)
    deck_m = material('deck', 0x9a6a42, 0.85)
    glass_m = material('glass', 0x1e3550, 0.15, 0.2, emit=0xffc27a, strength=0.6)
    dark_m = material('dark', 0x22252a, 0.7)
    lamp_m = material('lamp', 0xffffff, 0.3, emit=0xfff0c0, strength=8.0)
    net_m = material('net', 0x2f7a5a, 0.95)
    M = Mesh(name)
    n = 26
    secs = []
    for k in range(n + 1):
        t = k / n  # 0 stern .. 1 bow
        x = -L / 2 + L * t
        beam = B * (1 - max(0, (t - 0.55) / 0.45) ** 1.8) ** 0.9 * (0.82 + 0.18 * math.sin(min(t / 0.3, 1) * math.pi / 2))
        beam = max(beam, 0.02)
        sheer = H + 0.55 * max(0, t - 0.6) ** 2 / 0.16 + 0.15 * (1 - t) ** 3
        keel = -D * (1 - 0.15 * (1 - t) ** 2) * (1 - max(0, (t - 0.8) / 0.2) ** 2 * 0.4)
        prof = [(0, keel), (0.35, keel * 0.92), (0.7, keel * 0.6), (0.92, keel * 0.15), (1.0, H * 0.45), (1.03, sheer)]
        secs.append([(x, beam * px, z) for px, z in prof])
    for sgn in (1, -1):
        for k in range(n):
            for i in range(len(secs[k]) - 1):
                a, b = secs[k][i], secs[k][i + 1]
                c, d = secs[k + 1][i + 1], secs[k + 1][i]
                quad = [Vector((p[0], p[1] * sgn, p[2])) for p in (a, b, c, d)]
                if sgn < 0:
                    quad = quad[::-1]
                zc = sum(q.z for q in quad) / 4
                m = anti_m if zc < -0.12 else stripe_m if zc > H - 0.05 else hull_m
                M.face(quad, m)
    # Transom (stern) and deck.
    st = secs[0]
    M.face([Vector((p[0], -p[1], p[2])) for p in st] + [Vector((p[0], p[1], p[2])) for p in reversed(st[1:])], hull_m)
    deck = []
    for k in range(n + 1):
        x, y, _ = secs[k][-1]
        deck.append((x, y * 0.97))
    z_deck = H - 0.25
    M.face([Vector((x, y, z_deck)) for x, y in deck] + [Vector((x, -y, z_deck)) for x, y in reversed(deck)], deck_m)
    # Wheelhouse.
    M.box((-1.4, 0, z_deck + 1.0), (2.2, 1.9, 2.0), white_m)
    M.box((-1.4, 0, z_deck + 2.08), (2.6, 2.2, 0.16), hull_m)
    for y in (0.96, -0.96):
        M.box((-1.0, y, z_deck + 1.45), (1.3, 0.04, 0.6), glass_m)
    M.box((-0.29, 0, z_deck + 1.45), (0.04, 1.5, 0.6), glass_m)
    # Mast, boom, lights, fenders, net pile.
    M.cyl((1.4, 0, z_deck), (1.4, 0, z_deck + 5.2), 0.07, 0.05, white_m, seg=8)
    M.cyl((1.4, -0.9, z_deck + 3.6), (1.4, 0.9, z_deck + 3.6), 0.04, 0.04, white_m, seg=6)
    M.cyl((1.4, 0, z_deck + 1.2), (3.6, 0, z_deck + 0.9), 0.05, 0.04, dark_m, seg=6)
    M.sphere((1.4, 0, z_deck + 5.3), 0.12, lamp_m, seg=8, rings=6)
    M.sphere((-1.4, 0, z_deck + 2.35), 0.1, lamp_m, seg=8, rings=6)
    for x in (-3.0, -1.0, 1.0, 3.0):
        for y in (1, -1):
            M.cyl((x, y * B * 0.98, H - 0.35), (x, y * (B * 0.98 + 0.12), H - 0.35), 0.24, 0.24, dark_m, seg=10)
    M.sphere((-3.6, 0, z_deck + 0.3), 0.7, net_m, seg=10, rings=6, scale=(1.2, 1, 0.5))
    M.build(smooth_angle=40)
    export(name)


def rowboat(name: str) -> None:
    reset()
    m_h = material('hull', 0x2f6bd9, 0.5)
    m_i = material('inside', 0xe8dcc0, 0.8)
    M = Mesh(name)
    L, B, H = 4.2, 0.75, 0.55
    n = 16
    secs = []
    for k in range(n + 1):
        t = k / n
        x = -L / 2 + L * t
        beam = B * math.sin(math.pi * (0.12 + 0.88 * t)) ** 0.7
        secs.append([(x, 0, -0.25), (x, beam * 0.7, -0.18), (x, beam, H * 0.5), (x, beam * 1.02, H)])
    for sgn in (1, -1):
        for k in range(n):
            for i in range(3):
                q = [Vector((p[0], p[1] * sgn, p[2])) for p in (secs[k][i], secs[k][i + 1], secs[k + 1][i + 1], secs[k + 1][i])]
                M.face(q if sgn > 0 else q[::-1], m_h)
    M.face([Vector((sc[3][0], sc[3][1] * 0.95, 0.15)) for sc in secs] + [Vector((sc[3][0], -sc[3][1] * 0.95, 0.15)) for sc in reversed(secs)], m_i)
    M.build()
    export(name)


def ferry(name: str) -> None:
    reset()
    hull_m = material('hull', 0xf2f2ee, 0.5)
    red_m = material('red', 0xc0302a, 0.5)
    blue_m = material('blue', 0x1f4f9a, 0.5)
    glass_m = material('glass', 0x2a3a50, 0.1, 0.3, emit=0xffd8a0, strength=1.2)
    M = Mesh(name)
    L, B = 120.0, 20.0
    M.box((0, 0, -2), (L, B, 8), red_m)
    M.box((0, 0, 4), (L * 0.98, B, 8), hull_m)
    M.box((L * 0.5, 0, 2), (12, B * 0.6, 10), hull_m)
    for k, h in enumerate((8, 11, 14)):
        M.box((-L * 0.12 + k * 4, 0, h + 3), (L * (0.62 - k * 0.12), B * 0.86, 3), hull_m)
        M.box((-L * 0.12 + k * 4, 0, h + 3), (L * (0.6 - k * 0.12), B * 0.88, 0.9), glass_m)
    M.box((-L * 0.28, 0, 24), (8, 6, 8), blue_m)
    M.box((-L * 0.28, 0, 28.5), (8.4, 6.4, 1.2), red_m)
    M.build(smooth_angle=30)
    export(name)


# ---------------------------------------------------------------- street lamp
def lamp_ornate(name: str) -> None:
    reset()
    iron = material('iron', 0x1d2a26, 0.38, 0.65)
    glass = material('glass', 0xfff4dc, 0.2, emit=0xffc27a, strength=9.0)
    M = Mesh(name)
    M.cyl((0, 0, 0), (0, 0, 0.18), 0.34, 0.32, iron, seg=8)
    M.cyl((0, 0, 0.18), (0, 0, 0.75), 0.24, 0.17, iron, seg=8)
    M.cyl((0, 0, 0.75), (0, 0, 0.85), 0.2, 0.2, iron, seg=12)
    # Fluted column.
    rows = []
    for k in range(9):
        z = 0.85 + k * 0.42
        r = 0.11 - k * 0.004
        rows.append([Vector((math.cos(a) * r * (1.12 if i % 2 else 1), math.sin(a) * r * (1.12 if i % 2 else 1), z)) for i, a in enumerate(math.tau * j / 16 for j in range(16))])
    M.grid(rows, iron)
    for z in (1.6, 3.3, 4.2):
        M.cyl((0, 0, z), (0, 0, z + 0.08), 0.16, 0.16, iron, seg=12)
    # Arms with scroll curls and two lanterns.
    for sgn in (1, -1):
        pts = []
        for k in range(13):
            t = k / 12
            pts.append(Vector((sgn * 0.95 * t, 0, 4.2 + 0.35 * math.sin(math.pi * t) + 0.1 * t)))
        for a, b in zip(pts, pts[1:]):
            M.cyl(a, b, 0.045, 0.045, iron, seg=6, caps=False)
        for k in range(10):
            a0, a1 = k / 10 * math.tau * 0.85, (k + 1) / 10 * math.tau * 0.85
            r0, r1 = 0.22 * (1 - k / 14), 0.22 * (1 - (k + 1) / 14)
            c = Vector((sgn * 0.45, 0, 3.95))
            M.cyl(c + Vector((sgn * math.cos(a0) * r0, 0, math.sin(a0) * r0)), c + Vector((sgn * math.cos(a1) * r1, 0, math.sin(a1) * r1)), 0.03, 0.03, iron, seg=5, caps=False)
        top = Vector((sgn * 0.95, 0, 4.4))
        M.cyl(top - Vector((0, 0, 0.12)), top - Vector((0, 0, 0.2)), 0.08, 0.14, iron, seg=6)
        M.cyl(top - Vector((0, 0, 0.75)), top - Vector((0, 0, 0.2)), 0.12, 0.22, glass, seg=6)
        M.cyl(top - Vector((0, 0, 0.82)), top - Vector((0, 0, 0.75)), 0.06, 0.13, iron, seg=6)
        M.cyl(top - Vector((0, 0, 0.12)), top + Vector((0, 0, 0.1)), 0.26, 0.04, iron, seg=6)
        M.sphere(top + Vector((0, 0, 0.16)), 0.05, iron, seg=6, rings=4)
    M.sphere((0, 0, 4.75), 0.08, iron, seg=8, rings=5)
    M.build(smooth_angle=50)
    export(name)


# ---------------------------------------------------------------- port
def container(name: str) -> None:
    reset()
    paint = material('paint', 0xffffff, 0.55, 0.25)
    frame = material('frame', 0x6a6a6a, 0.6, 0.4)
    M = Mesh(name)
    Lx, W, H = 12.19, 2.44, 2.59
    M.box((0, 0, H / 2), (Lx - 0.2, W - 0.12, H - 0.16), paint)
    for k in range(int(Lx / 0.3)):
        x = -Lx / 2 + 0.25 + k * 0.3
        for y in (W / 2 - 0.04, -W / 2 + 0.04):
            M.box((x, y, H / 2), (0.12, 0.08, H - 0.3), paint, (0.9, 0.9, 0.9, 1))
    for x in (-Lx / 2 + 0.08, Lx / 2 - 0.08):
        for y in (-W / 2 + 0.08, W / 2 - 0.08):
            M.box((x, y, H / 2), (0.16, 0.16, H), frame)
        for z in (0.08, H - 0.08):
            M.box((x, 0, z), (0.16, W, 0.16), frame)
    for y in (-W / 2 + 0.08, W / 2 - 0.08):
        for z in (0.08, H - 0.08):
            M.box((0, y, z), (Lx, 0.16, 0.16), frame)
    for y in (-0.5, -0.25, 0.25, 0.5):
        M.box((Lx / 2 - 0.02, y, H / 2), (0.06, 0.05, H - 0.4), frame)
    M.build(smooth_angle=30)
    export(name)


def port_crane(name: str) -> None:
    reset()
    blue = material('blue', 0x2f5fb0, 0.5, 0.3)
    white = material('white', 0xeeeeea, 0.5, 0.2)
    dark = material('dark', 0x303438, 0.6, 0.4)
    win = material('win', 0x1e3550, 0.1, 0.3, emit=0xffd8a0, strength=1.5)
    red = material('red', 0xff3020, 0.4, emit=0xff3020, strength=6.0)
    M = Mesh(name)
    gauge, span = 30.0, 18.0
    for x in (-gauge / 2, gauge / 2):
        for y in (-span / 2, span / 2):
            M.box((x, y, 21), (1.6, 1.6, 42), blue)
        M.box((x, 0, 1.2), (2.2, span + 2, 2.4), dark)
        M.box((x, 0, 42), (1.8, span + 2, 2.2), blue)
    for y in (-span / 2, span / 2):
        M.box((0, y, 42), (gauge + 2, 1.8, 2.2), blue)
        M.box((0, y, 24), (gauge, 1.0, 1.4), blue)
    # Boom across the quay and out over the water (+x), back reach (-x).
    M.box((10, 0, 46), (95, 2.4, 3.0), white)
    for k in range(32):
        x = -36 + k * 3
        M.box((x, 1.2, 46), (0.25, 0.25, 3.0), white, rot=Matrix.Rotation(math.radians(40 if k % 2 else -40), 3, 'Y'))
        M.box((x, -1.2, 46), (0.25, 0.25, 3.0), white, rot=Matrix.Rotation(math.radians(40 if k % 2 else -40), 3, 'Y'))
    M.box((0, 0, 56), (4, 3, 18), blue)
    for x in (40, -26):
        M.cyl((0, 0, 64), (x, 0, 47.5), 0.15, 0.15, dark, seg=5)
    M.box((14, 0, 42.5), (3.2, 3, 3), white)
    M.box((14, 1.55, 42.5), (2.8, 0.05, 1.6), win)
    M.box((-30, 0, 47), (8, 5, 4), dark)
    M.sphere((0, 0, 65.3), 0.5, red, seg=8, rings=6)
    M.sphere((57, 0, 48), 0.4, red, seg=8, rings=6)
    M.build(smooth_angle=30)
    export(name)


# ---------------------------------------------------------------- people
def spectator(name: str, cheer: bool) -> None:
    """Shirt is pure white (tinted per instance in game); skin, hair and trousers keep their colours."""
    reset()
    m = material('body', 0xffffff, 0.8, vcol=True)
    M = Mesh(name)
    SHIRT, SKIN, PANTS, HAIR, SHOE = (1, 1, 1, 1), (0.85, 0.62, 0.45, 1), (0.16, 0.2, 0.32, 1), (0.12, 0.08, 0.06, 1), (0.1, 0.1, 0.12, 1)
    for y in (0.11, -0.11):
        M.cyl((0, y, 0.05), (0, y, 0.85), 0.085, 0.1, m, seg=7, color=PANTS)
        M.box((0.05, y, 0.04), (0.26, 0.11, 0.08), m, SHOE)
    M.cyl((0, 0, 0.85), (0, 0, 1.42), 0.2, 0.23, m, seg=9, color=SHIRT)
    M.cyl((0, 0, 1.42), (0, 0, 1.5), 0.23, 0.08, m, seg=9, color=SHIRT)
    M.cyl((0, 0, 1.48), (0, 0, 1.56), 0.05, 0.05, m, seg=6, color=SKIN)
    M.sphere((0.01, 0, 1.66), 0.115, m, seg=7, rings=5, color=SKIN, scale=(1, 0.9, 1.08))
    M.sphere((-0.01, 0, 1.71), 0.118, m, seg=7, rings=4, color=HAIR, scale=(1, 0.95, 0.75), half=True)
    for y in (0.27, -0.27):
        sh = Vector((0, y * 0.85, 1.4))
        if cheer:
            el = sh + Vector((0.05, y * 0.35, 0.3))
            hand = el + Vector((0.02, y * 0.1, 0.32))
        else:
            el = sh + Vector((0.02, y * 0.15, -0.3))
            hand = el + Vector((0.1, 0, -0.26))
        M.cyl(sh, el, 0.065, 0.055, m, seg=6, color=SHIRT)
        M.cyl(el, hand, 0.05, 0.045, m, seg=6, color=SKIN)
        M.sphere(hand, 0.055, m, seg=6, rings=4, color=SKIN)
    M.build(smooth_angle=60)
    export(name)


# ---------------------------------------------------------------- Maqam Echahid (Martyrs' Memorial, Algiers)
def maqam_echahid(name: str) -> None:
    """Three concrete palm fronds 92 m tall, joined by a turret two thirds up; eternal flame at the foot."""
    reset()
    concrete = material('concrete', 0xece6da, 0.75)
    rib = material('rib', 0xd8d0c2, 0.8)
    turret_m = material('turret', 0xe2dbcd, 0.7)
    win = material('win', 0x3a3428, 0.4, emit=0xffc27a, strength=2.0)
    flame = material('flame', 0xffa020, 0.3, emit=0xff9a20, strength=25.0)
    bronze = material('bronze', 0x6a4a2a, 0.45, 0.8)
    plaza = material('plaza', 0xd6cdbc, 0.85)
    M = Mesh(name)
    n = 40
    for j in range(3):
        az = math.tau * j / 3 + math.pi / 2
        out = Vector((math.cos(az), math.sin(az), 0))
        tan = Vector((-math.sin(az), math.cos(az), 0))
        rows = []
        for k in range(n + 1):
            t = k / n
            z = 92 * t
            # Leaves lean in to meet the turret at ~62 m, then flare slightly to their tips.
            if z < 62:
                r = 12.5 - 7.0 * (z / 62) ** 1.3
            else:
                r = 5.5 + 2.4 * ((z - 62) / 30) ** 1.6
            # Broadest around mid-height like a palm frond, narrow foot, slender tip.
            w = 1.6 + 4.4 * math.sin(math.pi * min(t / 0.92, 1.0)) ** 0.75 * (1 - 0.35 * t) + 0.3 * (1 - t)
            th = 1.5 * (1 - t) ** 0.4 + 0.4
            c = out * r + Vector((0, 0, z))
            # Lens-shaped section: wide face to the outside, a rib down the middle of the outer face.
            sec = []
            for q in range(10):
                a = math.tau * q / 10
                x = math.cos(a)
                y = math.sin(a)
                bulge = 0.35 if abs(x) < 0.3 and y > 0 else 0
                cup = -1.2 * w / 5 * (1 - x * x)  # concave outer face, edges swept outward
                sec.append(c + tan * (x * w) + out * (y * th * (1 - 0.5 * x * x) + bulge + cup + 1.2 * w / 5))
            rows.append(sec)
        M.grid(rows, concrete, cap_start=True, cap_end=True)
        # Bronze soldier statue at each leaf's foot.
        foot = out * 15 + Vector((0, 0, 0))
        M.box(foot + Vector((0, 0, 1.5)), (3, 3, 3), plaza)
        M.cyl(foot + Vector((0, 0, 3)), foot + Vector((0, 0, 7.5)), 0.9, 0.7, bronze, seg=8)
        M.sphere(foot + Vector((0, 0, 8.2)), 0.6, bronze, seg=8, rings=6)
        M.cyl(foot + Vector((0, 0, 7)), foot + Vector((0, 0, 9.5)) + tan * 0.6, 0.15, 0.1, bronze, seg=5)
    # Turret joining the leaves.
    M.cyl((0, 0, 60), (0, 0, 61.5), 7.6, 7.6, turret_m, seg=24)
    M.cyl((0, 0, 61.5), (0, 0, 67.5), 6.6, 6.6, turret_m, seg=24)
    M.cyl((0, 0, 63), (0, 0, 66), 6.65, 6.65, win, seg=24, caps=False)
    M.cyl((0, 0, 67.5), (0, 0, 69), 7.4, 6.2, turret_m, seg=24)
    # Plaza with steps and the eternal flame under the monument.
    for k, r in enumerate((34, 31, 28)):
        M.cyl((0, 0, -0.5 + k * 0.5), (0, 0, k * 0.5), r, r, plaza, seg=48)
    M.cyl((0, 0, 1), (0, 0, 2.2), 1.6, 2.2, bronze, seg=16)
    M.cyl((0, 0, 2.2), (0, 0, 5.5), 1.3, 0.05, flame, seg=10)
    M.build(smooth_angle=40)
    export(name)


# ---------------------------------------------------------------- main
JOBS = {
    'palm': lambda: palm('palm', 12.0, 3),
    'palm_b': lambda: palm('palm_b', 9.0, 11, fronds=15),
    'fishing_boat_blue': lambda: fishing_boat('fishing_boat_blue', 0x2a62c8, 0xffffff),
    'fishing_boat_green': lambda: fishing_boat('fishing_boat_green', 0x2f9a6a, 0xffd23f),
    'fishing_boat_red': lambda: fishing_boat('fishing_boat_red', 0xd23b2b, 0xffffff),
    'fishing_boat_white': lambda: fishing_boat('fishing_boat_white', 0xf2f0ea, 0x2a62c8),
    'rowboat': lambda: rowboat('rowboat'),
    'ferry': lambda: ferry('ferry'),
    'lamp_ornate': lambda: lamp_ornate('lamp_ornate'),
    'container': lambda: container('container'),
    'port_crane': lambda: port_crane('port_crane'),
    'spectator_cheer': lambda: spectator('spectator_cheer', True),
    'spectator_stand': lambda: spectator('spectator_stand', False),
    'maqam_echahid': lambda: maqam_echahid('maqam_echahid'),
    'palm_lo': lambda: palm('palm_lo', 11.0, 3, fronds=11, n_seg=10, leaf_every=1),
    'tree_broad_lo': lambda: broad_tree('tree_broad_lo', 10.0, 5, blobs=3, detail=1),
    'tree_cypress_lo': lambda: cypress('tree_cypress_lo', 10.0, 6, detail=1),
    'tree_acacia_lo': lambda: acacia('tree_acacia_lo', 7.0, 8, detail=1),
    'tree_broad': lambda: broad_tree('tree_broad', 11.0, 5),
    'tree_broad_b': lambda: broad_tree('tree_broad_b', 8.0, 9, leaf=(0.36, 0.56, 0.2)),
    'tree_tropical': lambda: broad_tree('tree_tropical', 13.0, 21, leaf=(0.18, 0.5, 0.16)),
    'tree_pine': lambda: pine_tree('tree_pine', 14.0, 4),
    'tree_cypress': lambda: cypress('tree_cypress', 10.0, 6),
    'tree_acacia': lambda: acacia('tree_acacia', 7.0, 8),
}
for nm, job in JOBS.items():
    if wanted(nm):
        job()
