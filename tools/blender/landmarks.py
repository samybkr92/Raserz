"""Landmarks at real scale, modelled in Blender: public/models/hero/lm_<name>.glb (origin at the base).

Usage: blender -b --python tools/blender/landmarks.py -- OUT_DIR [PREVIEW_DIR] [names...]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Matrix, Mesh, material, reset  # noqa: E402
from bmeshkit import export as _export  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/hero'
PREVIEW = argv[1] if len(argv) > 1 and '/' in argv[1] else None
ONLY = argv[2 if PREVIEW else 1:]



class props:  # noqa: N801 - keeps call sites short
    @staticmethod
    def export(name):
        _export(name, OUT, PREVIEW)


def girder(M, a, b, w, m):
    """Square-section beam between two points."""
    M.cyl(a, b, w, w, m, seg=4, caps=False)


def lattice_tower(M, h, w_at, m_at, stations, brace=8.0, legs_merge=None, leg_w=None):
    """Four corner girders following half-width w_at(z), X-braced on each face; below `legs_merge`
    the tower stands on four separate legs (Eiffel)."""
    mat_of = m_at if callable(m_at) else (lambda z: m_at)
    zs = [0.0]
    while zs[-1] < h:
        zs.append(min(h, zs[-1] + brace))
    corners = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    for i in range(len(zs) - 1):
        z0, z1 = zs[i], zs[i + 1]
        w0, w1 = w_at(z0), w_at(z1)
        m = mat_of((z0 + z1) / 2)
        if legs_merge and z1 <= legs_merge:
            L0, L1 = leg_w(z0), leg_w(z1)
            for sx, sy in corners:
                # One leg: square of side L hugging the outer corner.
                pts0 = [Vector((sx * (w0 - (L0 if cx else 0)), sy * (w0 - (L0 if cy else 0)), z0)) for cx, cy in ((0, 0), (1, 0), (1, 1), (0, 1))]
                pts1 = [Vector((sx * (w1 - (L1 if cx else 0)), sy * (w1 - (L1 if cy else 0)), z1)) for cx, cy in ((0, 0), (1, 0), (1, 1), (0, 1))]
                for k in range(4):
                    girder(M, pts0[k], pts1[k], 0.9, m)
                    girder(M, pts0[k], pts1[(k + 1) % 4], 0.3, m)
                    girder(M, pts0[(k + 1) % 4], pts1[k], 0.3, m)
                    girder(M, pts1[k], pts1[(k + 1) % 4], 0.35, m)
        else:
            p0 = [Vector((sx * w0, sy * w0, z0)) for sx, sy in corners]
            p1 = [Vector((sx * w1, sy * w1, z1)) for sx, sy in corners]
            for k in range(4):
                girder(M, p0[k], p1[k], 1.0 if z0 < h * 0.6 else 0.6, m)
                girder(M, p0[k], p1[(k + 1) % 4], 0.28, m)
                girder(M, p0[(k + 1) % 4], p1[k], 0.28, m)
                girder(M, p1[k], p1[(k + 1) % 4], 0.3, m)
    for z, size, th in stations:
        M.box((0, 0, z), (size, size, th), mat_of(z))


def eiffel():
    reset()
    iron = material('iron', 0x6e5a44, 0.55, 0.35)
    deck = material('deck', 0x5a4a38, 0.6, 0.3)
    glow = material('glow', 0xffd9a0, 0.4, emit=0xffc27a, strength=3.0)
    M = Mesh('eiffel')
    w = lambda z: 62.0 * math.exp(-z / 100.0) + 2.5  # noqa: E731
    leg = lambda z: 24.0 - 10.0 * z / 57.0  # noqa: E731
    lattice_tower(M, 276, w, iron, [], brace=9.0, legs_merge=57, leg_w=leg)
    # Great arches between the legs.
    for k in range(4):
        a = math.tau * k / 4
        d = Vector((math.cos(a), math.sin(a), 0))
        t = Vector((-math.sin(a), math.cos(a), 0))
        pts = []
        for j in range(17):
            th = math.pi * j / 16
            pts.append(d * (w(0) - 12) + t * (math.cos(th) * 38) + Vector((0, 0, 4 + math.sin(th) * 34)))
        for p0, p1 in zip(pts, pts[1:]):
            girder(M, p0, p1, 0.9, iron)
    for z, s, th in ((57, w(57) * 2 + 6, 4.5), (115, w(115) * 2 + 4, 3.5), (276, 18, 7)):
        M.box((0, 0, z), (s, s, th), deck)
        M.box((0, 0, z + th / 2 + 0.6), (s + 0.4, s + 0.4, 0.15), iron)
        M.box((0, 0, z - 0.6), (s - 1, s - 1, 0.6), glow)
    M.cyl((0, 0, 279), (0, 0, 300), 4, 2.5, deck, seg=8)
    M.cyl((0, 0, 300), (0, 0, 330), 0.8, 0.3, iron, seg=6)
    M.build(smooth_angle=20)
    props.export('lm_eiffel')


def tokyo_tower():
    reset()
    orange = material('orange', 0xff4a1f, 0.45, 0.2)
    white = material('white', 0xf4f4f0, 0.45, 0.2)
    deck = material('deck', 0x3a4048, 0.3, 0.3, emit=0xffe0b0, strength=2.0)
    M = Mesh('tokyo_tower')
    w = lambda z: 40.0 * math.exp(-z / 95.0) + 2.0  # noqa: E731
    leg = lambda z: 16.0 - 7.0 * z / 50.0  # noqa: E731
    # Alternating international-orange and white bands.
    lattice_tower(M, 255, w, lambda z: orange if int(z // 42) % 2 == 0 else white, [], brace=8.0, legs_merge=50, leg_w=leg)
    for z, s in ((150, 34), (250, 18)):
        M.box((0, 0, z), (s, s, 9), deck)
    M.cyl((0, 0, 255), (0, 0, 333), 1.5, 0.3, orange, seg=8)
    M.build(smooth_angle=20)
    props.export('lm_tokyo_tower')


def big_ben():
    reset()
    stone = material('stone', 0xd9c49a, 0.85)
    trim = material('trim', 0xc8b080, 0.8)
    roof = material('roof', 0x3a424c, 0.45, 0.4)
    gold = material('gold', 0xd8b04a, 0.25, 1.0)
    face = material('clockface', 0xfff6dc, 0.4, emit=0xfff0c8, strength=2.5)
    hands = material('hands', 0x1a1a1a, 0.5)
    M = Mesh('big_ben')
    W = 12.0
    M.box((0, 0, 27.5), (W, W, 55), stone)
    # Gothic panelling: vertical ribs and storey bands.
    for k in range(-2, 3):
        for sx, sy, rx, ry in ((1, 0, 0, 1), (-1, 0, 0, 1), (0, 1, 1, 0), (0, -1, 1, 0)):
            M.box((sx * (W / 2 + 0.15) + rx * k * 2.2, sy * (W / 2 + 0.15) + ry * k * 2.2, 27.5), (0.3 if sx else 0.5, 0.3 if sy else 0.5, 55), trim)
    for z in (8, 18, 28, 38, 48, 55):
        M.box((0, 0, z), (W + 0.8, W + 0.8, 0.6), trim)
    M.box((0, 0, 63), (W + 1.6, W + 1.6, 16), stone)
    for a in range(4):
        ang = math.tau * a / 4
        d = Vector((math.cos(ang), math.sin(ang), 0))
        c = d * (W / 2 + 0.85) + Vector((0, 0, 63))
        M.cyl(c, c + d * 0.15, 3.5, 3.5, face, seg=28)
        M.cyl(c + d * 0.15, c + d * 0.3, 3.9, 3.9, gold, seg=28, caps=False)
        M.box(c + d * 0.35 + Vector((0, 0, 1.0)), (0.25 if abs(d.x) > 0.5 else 0.12, 0.12 if abs(d.x) > 0.5 else 0.25, 2.2), hands)
    M.box((0, 0, 74), (W + 0.6, W + 0.6, 6), stone)
    for k in range(-1, 2):
        for sx, sy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            M.box((sx * (W / 2 + 0.31) + (k * 3.4 if sy else 0), sy * (W / 2 + 0.31) + (k * 3.4 if sx else 0), 74), (0.2 if sx else 2.2, 0.2 if sy else 2.2, 4.2), roof)
    # Steep spire with corner pinnacles.
    M.cyl((0, 0, 77), (0, 0, 96), W * 0.68, 0.4, roof, seg=4)
    M.cyl((0, 0, 96), (0, 0, 99), 0.3, 0.05, gold, seg=6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            M.cyl((sx * W / 2, sy * W / 2, 77), (sx * W / 2, sy * W / 2, 84), 0.8, 0.05, gold, seg=6)
    M.build(smooth_angle=25)
    props.export('lm_big_ben')


def colosseum():
    reset()
    trav = material('travertine', 0xd8c8a8, 0.9)
    dark = material('shade', 0x6a5e50, 0.95)
    M = Mesh('colosseum')
    A, B = 94.5, 78.0
    n = 80
    tiers = [(0, 10.5), (10.5, 22.0), (22.0, 33.5), (33.5, 48.0)]

    def P(i, r=1.0, z=0.0):
        a = math.tau * i / n
        return Vector((math.cos(a) * A * r, math.sin(a) * B * r, z))
    for i in range(n):
        a = math.tau * (i + 0.5) / n
        ruined = math.sin(a) < -0.25 and math.cos(a) > -0.6  # the south side lost its outer ring
        top = 2 if ruined else 4
        for t, (z0, z1) in enumerate(tiers[:top]):
            p0, p1 = P(i), P(i + 1)
            mid = (p0 + p1) / 2
            tan = (p1 - p0)
            L = tan.length
            tan.normalize()
            out = Vector((tan.y, -tan.x, 0))
            h = z1 - z0
            if t == 3:
                M.face([p0 + Vector((0, 0, z0)), p1 + Vector((0, 0, z0)), p1 + Vector((0, 0, z1)), p0 + Vector((0, 0, z1))], trav)
                continue
            # Pier on the left of the bay, arch over the opening, entablature band on top.
            pw = L * 0.28
            pier = mid - tan * (L / 2 - pw / 2)
            M.box(pier + Vector((0, 0, z0 + h / 2)), (pw, 2.4, h), trav, rot=Matrix.Rotation(math.atan2(tan.y, tan.x), 3, 'Z'))
            spring = z0 + h * 0.62
            r = (L - pw) / 2
            c = mid + tan * (pw / 2)
            for j in range(8):
                a0, a1 = math.pi * j / 8, math.pi * (j + 1) / 8
                q0 = c + tan * (math.cos(a0) * r) + Vector((0, 0, spring + math.sin(a0) * r * 0.9))
                q1 = c + tan * (math.cos(a1) * r) + Vector((0, 0, spring + math.sin(a1) * r * 0.9))
                M.face([q0, q1, Vector((q1.x, q1.y, z1 - 1.2)), Vector((q0.x, q0.y, z1 - 1.2))], trav)
            M.face([p0 + Vector((0, 0, z1 - 1.2)), p1 + Vector((0, 0, z1 - 1.2)), p1 + Vector((0, 0, z1)), p0 + Vector((0, 0, z1))], trav)
            # Dark vault behind the arches.
            inner = [p0 * 0.97, p1 * 0.97]
            M.face([inner[0] + Vector((0, 0, z0)), inner[1] + Vector((0, 0, z0)), inner[1] + Vector((0, 0, z1 - 1.2)), inner[0] + Vector((0, 0, z1 - 1.2))], dark)
        # Inner ring wall and the stepped cavea.
        for k, (r, z) in enumerate(((0.9, 38.0), (0.78, 30.0), (0.66, 20.0), (0.56, 10.0), (0.5, 4.0))):
            q0, q1 = P(i, r, z), P(i + 1, r, z)
            M.face([q0, q1, q1 + Vector((0, 0, -4)), q0 + Vector((0, 0, -4))], trav)
            if k < 4:
                r2, z2 = ((0.78, 30.0), (0.66, 20.0), (0.56, 10.0), (0.5, 4.0))[k]
                M.face([P(i, r2, z2), P(i + 1, r2, z2), q1 + Vector((0, 0, -4)), q0 + Vector((0, 0, -4))], dark)
    M.face([P(i, 0.5, 0.2) for i in range(n)], material('sand', 0xc8a878, 0.95))
    M.build(smooth_angle=20)
    props.export('lm_colosseum')


def siegestor():
    reset()
    stone = material('stone', 0xe0d4bc, 0.85)
    bronze = material('bronze', 0x3f5a48, 0.4, 0.7)
    M = Mesh('siegestor')
    W, D, H = 24.0, 12.0, 17.0
    # Three arches: the tall middle one and two side passages.
    for x0, x1, top in ((-12, -7.5, H), (-4.5, -3.5, H), (3.5, 4.5, H), (7.5, 12, H)):
        M.box(((x0 + x1) / 2, 0, top / 2), (x1 - x0, D, top), stone)
    M.box((-6, 0, 13), (3, D, 8), stone)
    M.box((6, 0, 13), (3, D, 8), stone)
    M.box((0, 0, 15), (7, D, 4), stone)
    for x in (-10.5, -6.5, 6.5, 10.5):
        for y in (-D / 2 - 0.6, D / 2 + 0.6):
            M.cyl((x, y, 0), (x, y, 13.5), 0.75, 0.7, stone, seg=12)
    M.box((0, 0, H + 1.2), (W + 1, D + 1.2, 2.4), stone)
    M.box((0, 0, H + 3.4), (W - 2, D - 2, 2.0), stone)
    # Bavaria quadriga on top.
    M.box((0, 0, H + 6), (4, 6, 2.8), bronze)
    for k in range(4):
        M.box((-2.4 + k * 1.6, -3, H + 6.5), (1.0, 3.2, 2.4), bronze)
    M.cyl((0, 1.5, H + 7.4), (0, 1.5, H + 11), 0.6, 0.4, bronze, seg=8)
    M.build(smooth_angle=30)
    props.export('lm_siegestor')


def kingdom_centre():
    reset()
    glass = material('glass', 0x7fa4c4, 0.12, 0.85)
    steel = material('steel', 0xc8ccd2, 0.3, 0.9)
    light = material('light', 0xd8e8ff, 0.3, emit=0x9fd0ff, strength=4.0)
    M = Mesh('kingdom_centre')
    # Lower tower: a tapering lens-shaped plan up to 183 m.
    rows = []
    for k in range(13):
        z = 183 * k / 12
        a, b = 38 - 6 * k / 12, 22 - 4 * k / 12
        rows.append([Vector((math.cos(t) * a, math.sin(t) * b * (1 - 0.5 * abs(math.cos(t)) ** 6), z)) for t in [math.tau * i / 24 for i in range(24)]])
    M.grid(rows, glass, cap_start=True, cap_end=True)
    # Upper section: two wings rising to the parabolic arch, joined by the sky bridge.
    for sx in (-1, 1):
        rows = []
        for k in range(15):
            t = k / 14
            z = 183 + 119 * t
            xc = sx * (20 - 10 * t ** 2)
            hw = 12 * (1 - 0.85 * t)
            rows.append([Vector((xc + math.cos(a) * hw, math.sin(a) * 16 * (1 - 0.75 * t), z)) for a in [math.tau * i / 12 for i in range(12)]])
        M.grid(rows, glass, cap_end=True)
        # Parabolic inner edge lit at night.
        for k in range(14):
            t0, t1 = k / 14, (k + 1) / 14
            M.cyl((sx * (8 - 9 * t0 ** 2), 0, 183 + 119 * t0), (sx * (8 - 9 * t1 ** 2), 0, 183 + 119 * t1), 0.4, 0.4, light, seg=6)
    M.box((0, 0, 290), (24, 6, 4), steel)
    M.box((0, 0, 288), (22, 5, 0.6), light)
    M.build(smooth_angle=35)
    props.export('lm_kingdom_centre')


JOBS = {'eiffel': eiffel, 'tokyo_tower': tokyo_tower, 'big_ben': big_ben, 'colosseum': colosseum, 'siegestor': siegestor, 'kingdom_centre': kingdom_centre}
for nm, job in JOBS.items():
    if not ONLY or nm in ONLY:
        job()
