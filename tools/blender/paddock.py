"""Driver paddock: one animated country vignette per driver -> public/models/paddock/<id>.glb.

Each plot (16 x 12 m) has the driver's home scenery and the driver doing a local tradition on a 4 s loop
(the Moroccan pours mint tea, the Japanese practises kendo, ...). The game parks the driver's car on the
right of the plot (Blender x +3.5..+6) and lines the plots up as the garage.

Usage: blender -b --python tools/blender/paddock.py -- OUT_DIR [PREVIEW_DIR] [id ...]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Mesh, reset  # noqa: E402
from paddock_kit import (M, Rig, arch_opening, bake, box, chair, cone, flags_string, ground, import_glb, lantern, lathe,  # noqa: E402
                         mountain, osc, palm, piece, pine, plant_pot, reset_mats, round_tree, sn, stool, table, window)

import human  # noqa: E402
import surfaces  # noqa: E402
if os.path.isdir(human.DATA):
    # MakeHuman people (CC0 data, see tools/fetch_makehuman.sh); without the data the blocky Rig is used.
    from paddock_kit import HumanRig as Rig  # noqa: E402,F811
from paddock_kit import LOOP, STEP  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/paddock'
PREVIEW = argv[1] if len(argv) > 1 and not argv[1].isidentifier() else None
ONLY = [a for a in argv[2 if PREVIEW else 1:]]
HERO = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'models', 'hero')

# id: ((female, skin, hair style, hair colour), suit, accent)
DRIVERS = {
    'samy': ((False, 0xc89068, 'short', 0x1a1210), 0x1b2a6b, 0x9b5cff),
    'teko': ((False, 0xf0d0b0, 'spiky', 0x141414), 0xff3b6b, 0xffffff),
    'rook': ((False, 0xf0c8a8, 'short', 0x7a4a24), 0xd23b2b, 0x2b2b3a),
    'mila': ((True, 0xf2d0b8, 'bob', 0xc8902a), 0x2f6bff, 0xff4f8b),
    'amine': ((False, 0xc89068, 'curly', 0x1a1210), 0xc8442b, 0x1f7a4a),
    'ox': ((False, 0xf0c8a8, 'buzz', 0xc8a060), 0x3a3f4a, 0xffd23f),
    'gena': ((True, 0xb07850, 'long', 0x2a1810), 0x2fa84f, 0x8a5a2b),
    'puck': ((False, 0xf0c0a0, 'quiff', 0xd8a040), 0xff9a1f, 0x2b6bff),
    'dread': ((False, 0x5a3a28, 'locs', 0x141010), 0x4a3a2a, 0xb0b7c3),
    'vera': ((True, 0xe0b890, 'braids', 0x141414), 0x8aff3a, 0x2b2b3a),
    'ramzi': ((False, 0xb88058, 'short', 0x141010), 0xe8c07a, 0x1f6b4a),
    'echo': ((True, 0x6a4430, 'afro', 0x141010), 0x2b8a3e, 0xffd23f),
    'kayo': ((False, 0xc89068, 'slick', 0x141010), 0x2a1446, 0xff7a1f),
    'cruz': ((False, 0x8a5a3a, 'buzz', 0x141010), 0x1fbf6a, 0xffd23f),
    'taro': ((False, 0xf0d0b0, 'short', 0x141414), 0xd21f2b, 0xffd23f),
    'skye': ((True, 0xf2d0b8, 'long', 0x6a3a1a), 0xe8eefc, 0x2f4bff),
    'vali': ((False, 0xc89068, 'slick', 0x141010), 0xf2f2f2, 0xd4a017),
    'zane': ((False, 0xe0ac86, 'quiff', 0x3a2416), 0x111122, 0x00ffd0),
    'blitz': ((False, 0xe0b48a, 'slick', 0x2a1810), 0xffd21f, 0x1a1426),
    'luna': ((True, 0xf0c8a8, 'long', 0x2a1810), 0x3f7fff, 0xffffff),
    'nyx': ((True, 0xe8bc94, 'bun', 0x141010), 0x1a1426, 0xb01f3a),
    'sol': ((False, 0xa87048, 'short', 0x141010), 0xffb01f, 0x1f3a8a),
}

# Everyday clothes per driver for their scene: (top, bottom, sleeves).
CLOTHES = {
    'samy': (0xf2f2f2, 0x1f2a4a, 'short'), 'teko': (0x1f2a5a, 0x1f2a5a, 'long'), 'rook': (0xa82a2a, 0x2a3a5a, 'long'),
    'mila': (0xf6f6f2, 0x1a1a1a, 'short'), 'amine': (0xe8dcc0, 0x3a2a1e, 'long'), 'ox': (0x5a5e66, 0x1a1a1a, 'none'),
    'gena': (0x2fa84f, 0xc8b088, 'none'), 'puck': (0xff9a1f, 0x2b6bff, 'short'), 'dread': (0x1a1a1a, 0xc81a1a, 'none'),
    'vera': (0x2a5ab8, 0x2a2a30, 'long'), 'ramzi': (0xf6f6f2, 0xf6f6f2, 'long'), 'echo': (0xf2eee4, 0x2b8a3e, 'long'),
    'kayo': (0x1a1a1a, 0x2a3a5a, 'short'), 'cruz': (0x1fbf6a, 0x1f3a8a, 'short'), 'taro': (0xb81a1a, 0x1a1a1a, 'long'),
    'skye': (0xe8eefc, 0x1f2a4a, 'long'), 'vali': (0xf6f6f2, 0xf6f6f2, 'long'), 'zane': (0x00a890, 0x1a1a1a, 'none'),
    'blitz': (0xf6f6f2, 0x2a2a2a, 'short'), 'luna': (0x3f7fff, 0xf6f6f2, 'short'), 'nyx': (0xb01f3a, 0xb01f3a, 'short'),
    'sol': (0x6ab0e0, 0xc8b090, 'short'),
}

V = {}


def vignette(fn):
    V[fn.__name__[2:]] = fn
    return fn


def stand(**kw):
    d = {'shR': (0, 7, 0), 'shL': (0, -7, 0)}
    d.update(kw)
    return d


def seated(dz=-0.35, **kw):
    d = {'thR': (-90, 0, 0), 'thL': (-90, 0, 0), 'knR': (90, 0, 0), 'knL': (90, 0, 0), 'shR': (0, 7, 0), 'shL': (0, -7, 0), 'root': ((0, 0, dz), (0, 0, 0))}
    d.update(kw)
    return d


def wall(S, x0, x1, y, h, color, depth=0.3):
    box(S, ((x0 + x1) / 2, y, h / 2), (x1 - x0, depth, h), M('wall', color, 0.85))


def windows(S, x0, x1, y, z0, rows, cols, color, frame=None, w=0.7, h=1.1, gap_z=1.5):
    for r in range(rows):
        for c in range(cols):
            x = x0 + (x1 - x0) * (c + 0.5) / cols
            z = z0 + r * gap_z
            box(S, (x, y - 0.17, z), (w, 0.06, h), M('window', color, 0.3, 0.2))
            if frame is not None:
                for sx in (-1, 1):
                    box(S, (x + sx * (w / 2 + 0.12), y - 0.18, z), (0.22, 0.05, h + 0.05), M('shutter', frame, 0.6))


# ============================================================ AFRICA

@vignette
def v_samy(S, rig_args):
    """Algiers: chaabi on the mandole at a café terrace under white arches; Maqam Echahid on the hill behind."""
    ground(S, 16, 12, 0xd8cbb8, tiles=((0xd8cbb8, 0xb8604a), 0.6))
    white, blue = 0xf6f4ee, 0x2f6bd9
    for k in range(4):
        arch_opening(S, -6 + k * 4, 4.2, 2.2, 3.4, 0.5, 4.0, 5.2, M('wall', white, 0.85))
    box(S, (0, 4.2, 5.4), (16.4, 0.7, 0.4), M('cornice', 0xe8e4da, 0.8))
    for k in range(4):
        box(S, (-6 + k * 4, 4.55, 1.6), (2.0, 0.05, 3.2), M('shutter', blue, 0.6))
    table(S, -0.6, -0.6, 0.7, 0.7, 0.72, 0x2a2a2a, round_=True)
    for dx in (-0.12, 0.1):
        S.cyl((-0.6 + dx, -0.6, 0.72), (-0.6 + dx, -0.6, 0.82), 0.03, 0.035, M('glass_tea', 0xc8402a, 0.1, 0, 0x8a2a1a, 0.4))
    lathe(S, (-0.6, -0.45, 0.72), [(0.06, 0), (0.1, 0.06), (0.08, 0.14), (0.03, 0.18)], M('teapot', 0xd8d8dc, 0.25, 0.9))
    chair(S, 0.4, -1.4, 0.3, 0x2a2a2a)
    plant_pot(S, -7, 2.4, s=1.6)
    plant_pot(S, 7, 2.4, s=1.6)
    palm(S, -7.2, 5.6, 7.5)
    import_glb(os.path.join(HERO, 'maqam_echahid.glb'), (3.5, 12, 1.0), 0.13)
    R = Rig('samy', *rig_args, clothes=CLOTHES['samy'], at=(-1.9, -0.3, 0), yaw=0.35)
    stool(S, -1.9, -0.2, 0.47, 0x6a4a30)
    # Mandole: pear body across the lap, neck to the left.
    def mandole(Mh):
        body = M('mandole', 0x8a4a22, 0.4)
        Mh.sphere((0, 0, 0), 0.2, body, seg=14, rings=8, scale=(1.25, 0.55, 1.0))
        Mh.cyl((0.2, 0, 0.0), (0.68, 0, 0.12), 0.035, 0.03, M('neck', 0x3a2414, 0.5))
        Mh.box((0.72, 0, 0.13), (0.12, 0.05, 0.06), M('neck', 0x3a2414, 0.5))
        Mh.sphere((-0.02, -0.11, 0.03), 0.05, M('rose', 0x1a1008, 0.6), seg=10, rings=4, scale=(1, 0.2, 1))
    inst = piece('samy_mandole', mandole, (0.03, -0.24, 0.12), R.parts['torso'])
    inst.rotation_euler = (0, math.radians(-12), math.radians(180))

    def anim(p):
        strum = sn(p, 8)
        R.pose(seated(head=(4 + 4 * sn(p, 2), 0, 8 * sn(p, 1)), torso=(6, 0, 4 * sn(p, 2)),
                      shR=(-38, 18, 0), elR=(-62 + 10 * strum, 0, -30), shL=(-62, -36, 10), elL=(-70, 0, 20),
                      knR=(90 + 6 * max(0, sn(p, 4)), 0, 0)))
    return R, [inst], anim


@vignette
def v_amine(S, rig_args):
    """Marrakech: pouring mint tea from high above the glass, zellige wall, brass lanterns, a horseshoe arch."""
    ground(S, 16, 12, 0xd9a07a, tiles=((0xd9a07a, 0xc0704a), 0.5))
    wall(S, -8, 8, 4.4, 5.5, 0xd98458)
    zel = [0x1f7a5a, 0xf2eee4, 0x2a5aa8, 0xf2eee4]
    for i in range(32):
        for j in range(6):
            box(S, (-7.75 + i * 0.5, 4.2, 0.2 + j * 0.25), (0.48, 0.05, 0.23), M('zellige', zel[(i + j) % 4], 0.3))
    arch_opening(S, 2.5, 4.15, 2.4, 3.6, 0.45, 3.6, 5.2, M('arch', 0xf2eee4, 0.7))
    for x in (-4.5, -1, 5.8):
        lantern(S, x, 2.6, 2.6, 0xffb860)
    box(S, (-1.6, -0.6, 0.02), (4.0, 3.0, 0.03), M('rug', 0x9a2a2a, 0.9))
    box(S, (-1.6, -0.6, 0.035), (3.4, 2.4, 0.02), M('rug2', 0x2a3a7a, 0.9))
    table(S, -0.9, -0.9, 0.8, 0.8, 0.38, 0x7a4a24, round_=True)
    S.cyl((-0.9, -0.9, 0.38), (-0.9, -0.9, 0.41), 0.36, 0.36, M('tray', 0xc8a050, 0.25, 0.9), seg=20)
    for k in range(3):
        S.cyl((-1.05 + k * 0.14, -1.05, 0.41), (-1.05 + k * 0.14, -1.05, 0.5), 0.028, 0.032, M('glass_tea', 0x7ac85a, 0.1, 0, 0x2a6a2a, 0.3))
    for (x, y) in ((-3.2, 0.4), (0.4, 0.6)):
        S.sphere((x, y, 0.22), 0.4, M('pouf', 0xc87a3a, 0.8), seg=12, rings=8, scale=(1, 1, 0.55))
    plant_pot(S, -7, 2.5, 0x2a5aa8, s=1.5)
    round_tree(S, 7, 2.5, 3.6, 0x4f8a32)
    R = Rig('amine', *rig_args, clothes=CLOTHES['amine'], at=(-1.9, -0.3, 0), yaw=0.5)
    S.sphere((-1.9, -0.2, 0.23), 0.42, M('pouf', 0xc87a3a, 0.8), seg=12, rings=8, scale=(1, 1, 0.55))
    teapot = piece('amine_teapot', lambda Mh: (
        lathe(Mh, (0, 0, -0.08), [(0.06, 0), (0.11, 0.05), (0.09, 0.14), (0.03, 0.2), (0.05, 0.22)], M('teapot', 0xd8d8dc, 0.2, 0.95)),
        Mh.cyl((0.08, 0, -0.02), (0.22, 0, 0.1), 0.018, 0.01, M('teapot', 0xd8d8dc, 0.2, 0.95), seg=6)), parent=None)
    R.attach(teapot, 'R', (0, 0, -0.04))
    teapot.rotation_euler = (0, 0, math.radians(90))
    glass = piece('amine_glass', lambda Mh: Mh.cyl((0, 0, -0.05), (0, 0, 0.05), 0.03, 0.035, M('glass_tea', 0x7ac85a, 0.1, 0, 0x2a6a2a, 0.3)), parent=None)
    R.attach(glass, 'L', (0, -0.02, -0.02))
    stream = piece('amine_tea', lambda Mh: Mh.cyl((0, 0, 0), (0, 0, -1), 0.008, 0.008, M('tea', 0xc8701a, 0.1, 0, 0x8a3a0a, 1.0), seg=6), (0, 0, 0), teapot)
    stream.location = (0.22, 0, 0.1)

    def anim(p):
        lift = window(p, 0.1, 0.45) * (1 - window(p, 0.75, 0.95))
        R.pose(seated(head=(-6 * lift + 8, 0, 10), torso=(4, 0, 0),
                      shR=(-50 - 105 * lift, 20 - 8 * lift, 0), elR=(-70 + 40 * lift, 0, 0),
                      shL=(-38, -20, 0), elL=(-75, 0, 0)))
        teapot.rotation_euler = (math.radians(-35 * lift), 0, math.radians(90))
        on = window(p, 0.32, 0.38) * (1 - window(p, 0.7, 0.76))
        stream.scale = (1, 1, max(0.001, on * (0.45 + 0.85 * lift)))
    return R, [teapot, glass, stream], anim


@vignette
def v_dread(S, rig_args):
    """Cape Town: boxing training on a heavy bag, Ndebele-painted gym wall, Table Mountain behind."""
    ground(S, 16, 12, 0x8a8478)
    box(S, (-1.2, -0.4, 0.02), (4, 4, 0.04), M('mat', 0x2a2a30, 0.9))
    wall(S, -8, 8, 4.4, 4.5, 0xf2eee4)
    cols = [0x1f3a8a, 0xd8262a, 0xf2b81a, 0x1f8a4a, 0x141414]
    for k in range(10):
        x = -7.2 + k * 1.6
        box(S, (x, 4.2, 2.2), (1.2, 0.06, 2.6), M('mural', cols[k % 5], 0.6))
        box(S, (x, 4.16, 2.2), (0.6, 0.06, 1.6), M('mural', cols[(k + 2) % 5], 0.6))
        box(S, (x, 4.13, 2.2), (0.2, 0.06, 2.2), M('mural', 0x141414, 0.6))
    mountain(S, 0, 22, 18, 1.0, 0x6a7a5a)
    box(S, (0, 22, 7), (30, 8, 14), M('table_mtn', 0x7a8a6a, 0.95))
    for k in range(4):
        S.cyl((6.5, 2.5, 0.25 + k * 0.32), (6.5, 2.5, 0.5 + k * 0.32), 0.45, 0.45, M('tyre', 0x1a1a1a, 0.9))
    box(S, (-5.5, 2.4, 0.25), (1.8, 0.45, 0.5), M('bench', 0x3a3a40, 0.6))
    # Bag frame and the bag (swings on its chain).
    gm = M('steel', 0x3a3e46, 0.4, 0.8)
    box(S, (-1.0, -0.1, 2.65), (0.12, 1.6, 0.12), gm)
    S.cyl((-1.0, 0.7, 0), (-1.0, 0.7, 2.65), 0.06, 0.06, gm)
    bag = piece('dread_bag', lambda Mh: (
        Mh.cyl((0, 0, -0.3), (0, 0, -1.25), 0.2, 0.2, M('bag', 0x8a1a1a, 0.6), seg=14),
        Mh.cyl((0, 0, 0), (0, 0, -0.3), 0.01, 0.01, M('chain', 0x8a8a8a, 0.4, 0.9), seg=4)), (-1.0, -0.8, 2.6))
    R = Rig('dread', *rig_args, clothes=CLOTHES['dread'], at=(-1.75, -0.8, 0), yaw=math.pi / 2,
            mocap=[('ual1', 'Punch_Jab', 1), ('ual1', 'Punch_Cross', 1), ('ual2', 'Melee_Hook', 1), ('ual2', 'Melee_Hook_Rec', 1), ('ual1', 'Punch_Jab', 1)])

    def anim(p):
        jab = max(0.0, sn(p, 4)) ** 2
        cross = max(0.0, sn(p, 4, 0.5)) ** 2
        bounce = 0.04 * abs(sn(p, 8))
        R.pose(stand(root=((0, 0, -0.06 + bounce), (0, 0, 18 * (jab - cross))),
                     torso=(8, 0, 12 * (cross - jab)), head=(6, 0, 0),
                     shL=(-70 - 22 * jab, -10, 0), elL=(-115 + 100 * jab, 0, 0),
                     shR=(-60 - 30 * cross, 15, 0), elR=(-125 + 110 * cross, 0, 0),
                     thR=(-12, 0, 0), knR=(20, 0, 0), thL=(-4, 0, 0), knL=(12, 0, 0)))
        bag.rotation_euler = (math.radians(-6 * (jab + cross)), math.radians(4 * (jab - cross)), 0)
    return R, [bag], anim


@vignette
def v_echo(S, rig_args):
    """Simien highlands: playing the krar outside a thatched tukul, coffee ceremony on a grass mat."""
    ground(S, 16, 12, 0x7a8a48)
    lathe(S, (3.5, 3.4, 0), [(2.4, 0), (2.4, 2.4)], M('mud', 0xb08a62, 0.95), seg=24)
    cone(S, (3.5, 3.4, 2.3), 3.0, 2.6, M('thatch', 0xc8a860, 0.95), seg=24)
    box(S, (3.5, 1.0, 1.0), (1.0, 0.1, 2.0), M('door', 0x5a3a1e, 0.8))
    for k in range(5):
        mountain(S, -14 + k * 7, 20 + (k % 2) * 4, 6 + k % 3, 9 + (k % 3) * 4, 0x6a7a4a)
    box(S, (-0.2, -1.0, 0.02), (2.0, 1.6, 0.02), M('grass_mat', 0x9ac04a, 0.9))
    S.cyl((0.0, -1.2, 0.02), (0.0, -1.2, 0.22), 0.16, 0.12, M('brazier', 0x3a3a3a, 0.7))
    lathe(S, (0.0, -1.2, 0.22), [(0.03, 0), (0.12, 0.08), (0.08, 0.18), (0.025, 0.32), (0.04, 0.36)], M('jebena', 0x2a1a12, 0.5))
    for k in range(5):
        S.cyl((-0.6 + k * 0.1, -0.7, 0.04), (-0.6 + k * 0.1, -0.7, 0.1), 0.03, 0.035, M('cup', 0xf2eee4, 0.4))
    round_tree(S, -6.5, 3, 5, 0x5a8a3a)
    R = Rig('echo', *rig_args, clothes=CLOTHES['echo'], at=(-1.9, -0.4, 0), yaw=0.25)
    stool(S, -1.9, -0.3, 0.45, 0x5a3a1e)
    krar = piece('echo_krar', lambda Mh: (
        Mh.sphere((0, 0, 0), 0.16, M('krar', 0x6a3a1a, 0.5), seg=12, rings=8, scale=(1, 0.45, 0.8)),
        Mh.cyl((-0.12, 0, 0.08), (-0.2, 0, 0.62), 0.018, 0.018, M('krar', 0x6a3a1a, 0.5), seg=6),
        Mh.cyl((0.12, 0, 0.08), (0.2, 0, 0.62), 0.018, 0.018, M('krar', 0x6a3a1a, 0.5), seg=6),
        Mh.cyl((-0.22, 0, 0.6), (0.22, 0, 0.6), 0.02, 0.02, M('krar', 0x6a3a1a, 0.5), seg=6)), (0.0, -0.32, 0.0), R.parts['torso'])

    def anim(p):
        pl = sn(p, 6)
        R.pose(seated(head=(6, 0, 10 * sn(p, 1)), torso=(4, 0, 3 * sn(p, 2)),
                      shR=(-45, 10, 0), elR=(-55 + 8 * pl, 0, 0), shL=(-50, -12, 0), elL=(-70 - 6 * sn(p, 3), 0, 0)))
        krar.rotation_euler = (math.radians(-8), 0, math.radians(3 * sn(p, 2)))
    return R, [krar], anim


@vignette
def v_sol(S, rig_args):
    """Giza: a fresh-juice stand under a striped awning, pyramids on the horizon."""
    ground(S, 16, 12, 0xd8bc8a)
    for k, (x, s) in enumerate(((-6, 14), (8, 19), (20, 11))):
        S.cyl((x, 40, 0), (x, 40, s * 0.95), s * 1.05, 0.01, M('pyramid', 0xd8b07a, 0.95), seg=4)
    palm(S, -6.8, 3.2, 7.2)
    palm(S, 6.8, 4.5, 6.5)
    counter = M('counter', 0x2a6a8a, 0.6)
    box(S, (-1.6, 0.6, 0.55), (3.6, 0.9, 1.1), counter)
    box(S, (-1.6, 0.6, 1.12), (3.8, 1.0, 0.06), M('top', 0xf2eee4, 0.4))
    for k in range(9):
        x = -3.4 + k * 0.44
        box(S, (x, 2.4, 3.05), (0.44, 3.4, 0.05), M('awning', 0xc8262a if k % 2 else 0xf2eee4, 0.7))
    for x in (-3.5, 0.3):
        S.cyl((x, 0.8, 0), (x, 0.8, 3.0), 0.05, 0.05, M('pole', 0x5a3a1e, 0.7))
        S.cyl((x, 4.0, 0), (x, 4.0, 3.0), 0.05, 0.05, M('pole', 0x5a3a1e, 0.7))
    fruit = [(0xf28a1a, 0.08), (0xf2c81a, 0.09), (0x7ab83a, 0.07), (0xd8262a, 0.07)]
    for c in range(4):
        box(S, (-3.0 + c * 0.9, 0.3, 1.25), (0.8, 0.5, 0.18), M('crate', 0x8a5a2a, 0.8))
        col, r = fruit[c]
        for i in range(8):
            S.sphere((-3.25 + c * 0.9 + (i % 4) * 0.16, 0.2 + (i // 4) * 0.18, 1.38), r, M('fruit', col, 0.5), seg=8, rings=5)
    for i in range(4):
        S.cyl((-0.9 + i * 0.14, 0.2, 1.15), (-0.9 + i * 0.14, 0.2, 1.3), 0.035, 0.04, M('juice', 0xf28a1a, 0.15, 0, 0x8a3a0a, 0.2))
    for k in range(6):
        S.cyl((2.8 + k * 0.08, 2.8, 0), (2.9 + k * 0.08, 2.9, 2.2), 0.03, 0.03, M('cane', 0x8ab04a, 0.7), seg=6)
    R = Rig('sol', *rig_args, clothes=CLOTHES['sol'], at=(-1.6, 1.5, 0), yaw=0.0,
            mocap=[('ual1', 'Idle_Talking_Loop', 1), ('ual1', 'PickUp_Table', 1)])
    jug = piece('sol_jug', lambda Mh: lathe(Mh, (0, 0, -0.12), [(0.07, 0), (0.09, 0.1), (0.07, 0.2), (0.08, 0.24)], M('jug', 0xd8e8f0, 0.1, 0.2)), parent=None)
    R.attach(jug, 'R', (0, -0.03, 0))

    def anim(p):
        pour = window(p, 0.2, 0.4) * (1 - window(p, 0.7, 0.9))
        R.pose(stand(head=(10, 0, 12 * sn(p, 1)), torso=(6, 0, 0),
                     shR=(-55 - 20 * pour, 18, -10), elR=(-60 + 15 * pour, 0, 0), shL=(-35, -10, 0), elL=(-60, 0, 0)))
        jug.rotation_euler = (0, 0, 0) if R.clips else (0, math.radians(-70 * pour), 0)
    return R, [jug], anim


# ============================================================ EUROPE

@vignette
def v_mila(S, rig_args):
    """London: pulling a pint behind the bar of a green-fronted pub, red phone box outside."""
    ground(S, 16, 12, 0x9a9a98, tiles=((0x9a9a98, 0x8a8a88), 1.0))
    wall(S, -8, 8, 4.6, 6.0, 0x8a3a2a)
    box(S, (-1, 4.35, 1.9), (9, 0.2, 3.8), M('pubfront', 0x1f4a32, 0.5))
    box(S, (-1, 4.2, 3.75), (9.2, 0.3, 0.6), M('fascia', 0x14301f, 0.5))
    windows(S, -4.6, 2.6, 4.4, 1.8, 1, 3, 0xffd08a, w=1.8, h=1.9)
    for x in (-5.2, 3.2):
        lantern(S, x, 3.9, 3.0, 0xffd08a, 0x2a2a2a)
    for x in (-4, 2):
        S.sphere((x, 3.8, 4.4), 0.35, M('basket', 0xd83a6a, 0.8), seg=10, rings=6)
    bar = M('bar', 0x4a2a14, 0.45)
    box(S, (-1.6, 0.4, 0.55), (3.4, 0.7, 1.1), bar)
    box(S, (-1.6, 0.4, 1.12), (3.6, 0.8, 0.06), M('bartop', 0x2a160a, 0.3))
    for k in range(3):
        S.cyl((-2.0 + k * 0.3, 0.55, 1.15), (-2.0 + k * 0.3, 0.55, 1.5), 0.025, 0.025, M('brass', 0xc8a050, 0.3, 0.9), seg=6)
    box(S, (6.4, 2.6, 1.3), (1.0, 1.0, 2.6), M('phonebox', 0xc8101a, 0.4))
    box(S, (6.4, 2.6, 2.7), (1.1, 1.1, 0.25), M('phonebox', 0xc8101a, 0.4))
    box(S, (6.4, 2.08, 1.4), (0.75, 0.04, 1.7), M('glass', 0xbcd0d8, 0.1, 0.3))
    import_glb(os.path.join(HERO, 'lm_big_ben.glb'), (-9, 26, 0), 0.25)
    R = Rig('mila', *rig_args, clothes=CLOTHES['mila'], at=(-1.7, 1.1, 0), yaw=0.0,
            mocap=[('ual1', 'Idle_Talking_Loop', 1), ('ual2', 'Consume', 1)])
    tap = piece('mila_tap', lambda Mh: Mh.cyl((0, 0, 0), (0, 0, 0.3), 0.025, 0.03, M('taphandle', 0x1a1a1a, 0.4), seg=8), (-1.4, 0.55, 1.5))
    pint = piece('mila_pint', lambda Mh: (
        Mh.cyl((0, 0, -0.08), (0, 0, 0.08), 0.04, 0.048, M('beer', 0xc8801a, 0.1, 0, 0x6a3a0a, 0.3), seg=12),
        Mh.cyl((0, 0, 0.08), (0, 0, 0.11), 0.048, 0.048, M('foam', 0xf6f0e0, 0.5), seg=12)), parent=None)
    R.attach(pint, 'L', (0, -0.04, 0))

    def anim(p):
        pull = window(p, 0.15, 0.35) * (1 - window(p, 0.65, 0.85))
        R.pose(stand(head=(8, 0, -8 + 14 * sn(p, 1)), torso=(4, 0, -6),
                     shR=(-75 - 25 * pull, 8, 0), elR=(-40 + 20 * pull, 0, 0), shL=(-45, -8, 0), elL=(-60, 0, 0)))
        tap.rotation_euler = (math.radians(30 * pull), 0, 0)
        pint.scale = (1, 1, 1)
    return R, [tap, pint], anim


@vignette
def v_ox(S, rig_args):
    """Munich: overhead presses in a beer-garden courtyard, half-timbered house behind."""
    ground(S, 16, 12, 0xb8b0a0)
    wall(S, -8, 8, 4.6, 7.0, 0xf2eee4)
    dark = M('timber', 0x3a2414, 0.7)
    for k in range(9):
        box(S, (-8 + k * 2, 4.4, 3.5), (0.22, 0.12, 7), dark)
    for z in (0.3, 3.4, 6.8):
        box(S, (0, 4.4, z), (16, 0.12, 0.22), dark)
    for k in range(8):
        box(S, (-7 + k * 2, 4.4, 1.9), (2.6, 0.1, 0.18), dark, 0.0)
    windows(S, -6, 6, 4.6, 4.8, 1, 4, 0xbcd0e0, frame=0x1f6a3a)
    box(S, (0, 4.8, 7.6), (16.6, 2.2, 1.2), M('roof', 0xa8483a, 0.8))
    for k in range(3):
        table(S, 4.2 + k * 0.0, -0.8 + k * 1.6, 2.4, 0.8, 0.76, 0x8a6a42)
    for k in range(2):
        S.cyl((4.0 + k * 0.4, -0.8, 0.76), (4.0 + k * 0.4, -0.8, 1.0), 0.06, 0.06, M('stein', 0xe8e0d0, 0.4), seg=10)
    box(S, (-1.8, -0.6, 0.02), (3.2, 2.6, 0.04), M('mat', 0x2a2a30, 0.9))
    round_tree(S, -6.8, 2.5, 5.2, 0x4f8a32)
    import_glb(os.path.join(HERO, 'lm_siegestor.glb'), (12, 30, 0), 0.7)
    R = Rig('ox', *rig_args, clothes=CLOTHES['ox'], at=(-1.8, -0.5, 0), yaw=0.0)

    def bar(Mh):
        st = M('steel', 0xc8ccd2, 0.25, 0.95)
        Mh.cyl((-0.9, 0, 0), (0.9, 0, 0), 0.02, 0.02, st, seg=8)
        for sx in (-1, 1):
            Mh.cyl((sx * 0.62, 0, 0), (sx * 0.72, 0, 0), 0.22, 0.22, M('plate', 0x1a1a1a, 0.6), seg=16)
    barbell = piece('ox_bar', bar, (0, 0, 0), None)
    R.attach(barbell, 'R', (0.215, -0.02, 0))

    def anim(p):
        up = osc(p, 0, 1, 2)
        R.pose(stand(root=((0, 0, -0.06 * (1 - up)), (0, 0, 0)), head=(-6 * up, 0, 0),
                     shR=(-60 - 115 * up, 10 - 6 * up, 0), elR=(-140 + 130 * up, 0, 0),
                     shL=(-60 - 115 * up, -10 + 6 * up, 0), elL=(-140 + 130 * up, 0, 0),
                     thR=(-12 * (1 - up), 0, 0), knR=(22 * (1 - up), 0, 0), thL=(-12 * (1 - up), 0, 0), knL=(22 * (1 - up), 0, 0)))
    return R, [barbell], anim


@vignette
def v_skye(S, rig_args):
    """Paris: painting at an easel outside a café, Eiffel Tower behind the rooftops."""
    ground(S, 16, 12, 0xa8a49c, tiles=((0xa8a49c, 0x989490), 0.5))
    wall(S, -8, 8, 4.6, 7.5, 0xeee3cf)
    windows(S, -6.5, 6.5, 4.6, 3.6, 2, 5, 0x6a8090, frame=None, h=1.4, gap_z=2.2)
    for k in range(5):
        box(S, (-6.5 + k * 3.25 + 0.0, 4.15, 3.0), (1.3, 0.5, 0.06), M('balcony', 0x1a1a1a, 0.5, 0.6))
    for k in range(10):
        box(S, (-4.5 + k * 0.5, 3.4, 2.7), (0.5, 1.8, 0.04), M('awning', 0xc81a2a if k % 2 else 0xf6f4ee, 0.7), 0.0)
    for x in (-3.6, 0.4):
        table(S, x, 2.4, 0.6, 0.6, 0.72, 0x2a2a2a, round_=True)
        chair(S, x + 0.6, 2.5, -0.5, 0x8a5a2a)
    S.cyl((6.2, 1.2, 0), (6.2, 1.2, 3.6), 0.07, 0.05, M('lampost', 0x1a2a20, 0.5, 0.5))
    lantern(S, 6.2, 1.2, 3.2, 0xffd08a, 0x1a2a20)
    import_glb(os.path.join(HERO, 'lm_eiffel.glb'), (10, 60, 0), 0.15)
    # Easel and canvas.
    em = M('easel', 0x8a5a2a, 0.7)
    for dx in (-0.35, 0.35):
        S.cyl((-0.4 + dx, -1.2, 0), (-0.4 + dx * 0.4, -1.3, 1.8), 0.025, 0.025, em, seg=6)
    S.cyl((-0.4, -0.7, 0), (-0.4, -1.2, 1.6), 0.025, 0.025, em, seg=6)
    box(S, (-0.4, -1.32, 1.25), (0.9, 0.04, 0.7), M('canvas', 0xf6f4ee, 0.8))
    for k, c in enumerate((0x6aa8e0, 0xf2a03a, 0x3a8a4a)):
        box(S, (-0.55 + k * 0.15, -1.35, 1.2 + k * 0.08), (0.3, 0.02, 0.18), M('paint', c, 0.6))
    R = Rig('skye', *rig_args, clothes=CLOTHES['skye'], at=(-1.3, -0.4, 0), yaw=-0.9)
    brush = piece('skye_brush', lambda Mh: Mh.cyl((0, 0, 0), (0, -0.2, 0.05), 0.008, 0.006, M('brush', 0x2a1a0a, 0.5), seg=5), parent=None)
    R.attach(brush, 'R', (0, -0.03, 0))
    palette = piece('skye_palette', lambda Mh: Mh.cyl((0, 0, -0.01), (0, 0, 0.01), 0.15, 0.15, M('palette', 0xc89a5a, 0.6), seg=14), parent=None)
    R.attach(palette, 'L', (0, -0.06, 0))

    def anim(p):
        st = sn(p, 5)
        R.pose(stand(head=(4, 0, 6 * sn(p, 1)), torso=(4, 0, 0),
                     shR=(-75 + 8 * st, 20 + 8 * sn(p, 5, 0.25), 0), elR=(-45 + 10 * st, 0, 0), shL=(-30, -18, 0), elL=(-80, 0, 0)))
    return R, [brush, palette], anim


@vignette
def v_blitz(S, rig_args):
    """Rome: tossing pizza dough by a wood-fired oven, a Vespa parked, the Colosseum beyond."""
    ground(S, 16, 12, 0xc8b49a, tiles=((0xc8b49a, 0xb8a48a), 0.4))
    wall(S, -8, 8, 4.6, 5.5, 0xe0a060)
    windows(S, -6, 6, 4.6, 3.4, 1, 4, 0x6a5040, frame=0x3a6a3a)
    S.sphere((-3.6, 3.0, 0.9), 1.6, M('oven', 0xb05a3a, 0.9), seg=18, rings=10, half=True)
    box(S, (-3.6, 3.0, 0.45), (3.4, 3.2, 0.9), M('ovenbase', 0x8a6a52, 0.9))
    S.sphere((-3.6, 1.55, 1.3), 0.45, M('fire', 0xff8a3a, 0.4, 0, 0xff6a1a, 8.0), seg=10, rings=6, scale=(1, 0.3, 0.8))
    box(S, (-0.4, 0.4, 0.5), (2.6, 0.8, 1.0), M('counter', 0xf2eee4, 0.5))
    box(S, (-0.4, 0.4, 1.02), (2.7, 0.9, 0.05), M('marble', 0xe8e4dc, 0.3))
    for k, c in enumerate((0xd8262a, 0xf6f0e0, 0x3a8a3a)):
        S.cyl((0.2 + k * 0.2, 0.4, 1.05), (0.2 + k * 0.2, 0.4, 1.15), 0.08, 0.08, M('bowl', c, 0.5), seg=10)
    # Vespa.
    vm = M('vespa', 0x6ab8c8, 0.3, 0.2)
    S.sphere((6.4, 2.2, 0.55), 0.45, vm, seg=12, rings=8, scale=(1.6, 0.6, 0.7))
    for dy in (-0.7, 0.8):
        S.cyl((6.3, 2.2 + dy, 0.22), (6.5, 2.2 + dy, 0.22), 0.22, 0.22, M('tyre', 0x1a1a1a, 0.8), seg=12)
    import_glb(os.path.join(HERO, 'lm_colosseum.glb'), (12, 50, 0), 0.5)
    R = Rig('blitz', *rig_args, clothes=CLOTHES['blitz'], at=(-0.6, 1.2, 0), yaw=0.0)
    dough = piece('blitz_dough', lambda Mh: Mh.cyl((0, 0, -0.008), (0, 0, 0.008), 0.24, 0.24, M('dough', 0xf2e0b0, 0.8), seg=18), (-0.6, 0.95, 1.6))

    def anim(p):
        t = (p * 2) % 1
        fly = math.sin(math.pi * window(t, 0.15, 0.85))
        R.pose(stand(head=(-14 * fly, 0, 0), shR=(-115 - 25 * fly, 18, 0), elR=(-60 + 25 * fly, 0, 0), shL=(-115 - 25 * fly, -18, 0), elL=(-60 + 25 * fly, 0, 0)))
        dough.location = (-0.6, 0.95, 1.75 + 1.1 * fly)
        dough.rotation_euler = (math.radians(6 * sn(p, 4)), 0, math.tau * p * 3)
    return R, [dough], anim


@vignette
def v_luna(S, rig_args):
    """Santorini: shaping a vase on the potter's wheel, white walls, blue door and dome, bougainvillea."""
    ground(S, 16, 12, 0xeeeae2)
    wall(S, -8, 3, 4.4, 4.2, 0xffffff)
    box(S, (-4.4, 4.2, 1.2), (1.1, 0.1, 2.4), M('door', 0x1f5fd9, 0.5))
    box(S, (-1.2, 4.2, 2.0), (0.9, 0.1, 0.9), M('door', 0x1f5fd9, 0.5))
    box(S, (5.5, 5.0, 2.0), (5, 3, 4), M('wall', 0xffffff, 0.85))
    S.sphere((5.5, 5.0, 4.0), 1.6, M('dome', 0x1f5fd9, 0.4), seg=20, rings=10, half=True)
    for k in range(14):
        S.sphere((-7.5 + (k % 7) * 0.9, 3.9, 3.6 + (k // 7) * 0.5 + (k % 3) * 0.15), 0.42, M('bougainvillea', 0xd81a8a, 0.8), seg=8, rings=6)
    round_tree(S, 7, 1.5, 3.4, 0x7a8a5a, 0x6a5a40)
    for k in range(3):
        lathe(S, (-6.5 + k * 0.7, 1.6, 0), [(0.1, 0), (0.28, 0.3), (0.22, 0.6), (0.1, 0.75), (0.13, 0.8)], M('amphora', 0xc8704a, 0.8), seg=14)
    S.cyl((-1.25, -0.72, 0), (-1.25, -0.72, 0.55), 0.35, 0.3, M('wheelbase', 0x6a5a4a, 0.8), seg=16)
    R = Rig('luna', *rig_args, clothes=CLOTHES['luna'], at=(-1.75, -0.6, 0), yaw=-1.35)
    stool(S, -1.85, -0.6, 0.45, 0x8a6a42)
    wheel = piece('luna_wheel', lambda Mh: (
        Mh.cyl((0, 0, 0), (0, 0, 0.04), 0.3, 0.3, M('wheel', 0x4a4a4a, 0.5, 0.5), seg=18),
        lathe(Mh, (0, 0, 0.04), [(0.08, 0), (0.12, 0.08), (0.08, 0.2), (0.06, 0.26)], M('clay', 0xb86a42, 0.6), seg=16),
        Mh.box((0.1, 0, 0.1), (0.04, 0.02, 0.08), M('clay_mark', 0x8a4a2a, 0.6))), (-1.25, -0.72, 0.55))

    def anim(p):
        R.pose(seated(head=(18, 0, 0), torso=(16, 0, 0),
                      shR=(-55 + 4 * sn(p, 3), 4, 0), elR=(-40, 0, 0), shL=(-55 + 4 * sn(p, 3, 0.5), -4, 0), elL=(-40, 0, 0)))
        wheel.rotation_euler = (0, 0, math.tau * p * 6)
    return R, [wheel], anim


@vignette
def v_nyx(S, rig_args):
    """Seville: flamenco in a tiled Andalusian patio with an orange tree and a fountain."""
    ground(S, 16, 12, 0xc8805a, tiles=((0xc8805a, 0xb06a48), 0.5))
    wall(S, -8, 8, 4.4, 5.5, 0xf6f2e8)
    tile = [0x1f4aa8, 0xf6f2e8, 0xe8a83a, 0xf6f2e8]
    for i in range(32):
        for j in range(5):
            box(S, (-7.75 + i * 0.5, 4.2, 0.15 + j * 0.24), (0.48, 0.05, 0.22), M('azulejo', tile[(i + 2 * j) % 4], 0.3))
    for k in range(3):
        arch_opening(S, -5 + k * 5, 4.15, 2.0, 3.4, 0.4, 5.0, 5.4, M('arch', 0xf6f2e8, 0.8))
    lathe(S, (4.2, 1.2, 0), [(0.9, 0), (0.9, 0.5), (0.8, 0.55)], M('fountain', 0x3a7ab8, 0.4), seg=20)
    S.cyl((4.2, 1.2, 0.5), (4.2, 1.2, 1.1), 0.08, 0.08, M('fountain', 0x3a7ab8, 0.4))
    round_tree(S, -6.5, 2.4, 3.8, 0x3f7a2e)
    for k in range(6):
        S.sphere((-6.5 + (k % 3) * 0.6 - 0.6, 2.0 + (k // 3) * 0.5, 2.6 + (k % 2) * 0.4), 0.09, M('orange', 0xf28a1a, 0.5), seg=8, rings=5)
    chair(S, 1.4, 1.6, 0.4, 0x5a3a1e)
    guitar = M('guitar', 0xc8803a, 0.4)
    S.sphere((1.45, 1.4, 0.75), 0.22, guitar, seg=12, rings=8, scale=(0.8, 0.3, 1.1))
    S.cyl((1.45, 1.5, 0.95), (1.45, 1.75, 1.5), 0.03, 0.03, M('guitarneck', 0x3a2414, 0.5))
    R = Rig('nyx', *rig_args, clothes=CLOTHES['nyx'], at=(-1.6, -0.5, 0), outfit='skirt', mocap=[('ual1', 'Dance_Loop', 4)])

    def anim(p):
        spin = 360 * window(p, 0.35, 0.65)
        stamp = max(0.0, sn(p, 6))
        R.pose(stand(root=((0, 0, 0.02 * stamp), (0, 0, spin)), head=(-6, 0, 10 * sn(p, 2)), torso=(-6, 0, 8 * sn(p, 2)),
                     shR=(-160 + 10 * sn(p, 2), 30, 0), elR=(-40, 0, -20), shL=(-140 + 10 * sn(p, 2, 0.5), -40, 0), elL=(-50, 0, 20),
                     thR=(-20 * stamp, 0, 0), knR=(35 * stamp, 0, 0)))
    return R, [], anim


# ============================================================ ASIA / OCEANIA

@vignette
def v_teko(S, rig_args):
    """Tokyo: kendo strikes on a wooden dojo deck under a cherry tree and a red torii."""
    ground(S, 16, 12, 0x9aa070)
    for k in range(10):
        box(S, (-1.0, -3.0 + k * 0.6, 0.06), (7, 0.58, 0.12), M('deck', 0xb0844a if k % 2 else 0xa07840, 0.6))
    red = M('torii', 0xc8201a, 0.5)
    for x in (2.6, 6.2):
        S.cyl((x, 3.6, 0), (x, 3.6, 4.2), 0.2, 0.18, red, seg=12)
    box(S, (4.4, 3.6, 4.5), (5.2, 0.4, 0.3), M('torii_top', 0x1a1a1a, 0.5))
    box(S, (4.4, 3.6, 3.7), (4.4, 0.3, 0.25), red)
    S.cyl((-5.6, 3.0, 0), (-5.4, 3.0, 2.8), 0.25, 0.18, M('bark', 0x4a3024, 0.9), seg=8)
    for k in range(9):
        a = k * 0.7
        S.sphere((-5.4 + math.cos(a) * 1.5, 3.0 + math.sin(a) * 1.2, 3.4 + (k % 3) * 0.5), 0.9, M('sakura', 0xf6b8d0, 0.8), seg=10, rings=7)
    lathe(S, (-7, 0.5, 0), [(0.3, 0), (0.2, 0.3), (0.15, 0.9), (0.4, 1.0), (0.35, 1.3), (0.05, 1.6)], M('stone', 0x8a8a84, 0.95), seg=8)
    lantern(S, 0.8, 3.2, 2.4, 0xfff0e0, 0x1a1a1a)
    import_glb(os.path.join(HERO, 'lm_tokyo_tower.glb'), (14, 70, 0), 0.15)
    R = Rig('teko', *rig_args, clothes=CLOTHES['teko'], at=(-1.6, -0.6, 0.12), yaw=0.0,
            mocap=[('ual1', 'Sword_Idle', 1), ('ual1', 'Sword_Attack', 1), ('ual2', 'Sword_Regular_A', 1), ('ual2', 'Sword_Regular_A_Rec', 1)])
    shinai = piece('teko_shinai', lambda Mh: (
        Mh.cyl((0, 0, 0.05), (0, -1.1, 0.0), 0.022, 0.02, M('bamboo', 0xd8c890, 0.6), seg=6),
        Mh.cyl((0, 0.15, 0.05), (0, 0.0, 0.05), 0.026, 0.026, M('grip', 0xf2eee4, 0.7), seg=6)), parent=None)
    R.attach(shinai, 'R', (0.05, 0.0, 0.02))

    def anim(p):
        t = (p * 2) % 1
        strike = window(t, 0.45, 0.55) * (1 - window(t, 0.75, 1.0))
        lift = 1 - strike
        R.pose(stand(root=((0, -0.18 * strike, 0), (0, 0, 0)), torso=(8 * strike, 0, 0), head=(4, 0, 0),
                     shR=(-90 - 70 * lift, 12, 0), elR=(-30 * lift, 0, 0), shL=(-90 - 70 * lift, -12, 0), elL=(-30 * lift, 0, 0),
                     thR=(-25 * strike, 0, 0), knR=(15 * strike, 0, 0), thL=(10, 0, 0), knL=(20, 0, 0)))
        shinai.rotation_euler = (0, 0, 0) if R.clips else (math.radians(-60 + 60 * strike), 0, math.radians(-15))
    return R, [shinai], anim


@vignette
def v_taro(S, rig_args):
    """China: slow tai chi in front of a red pavilion with lanterns and bamboo."""
    ground(S, 16, 12, 0xb8b0a0, tiles=((0xb8b0a0, 0xa8a090), 0.8))
    red, green = M('pillar', 0xb81a1a, 0.5), M('rooftile', 0x2a6a4a, 0.5)
    for x in (-4, -1, 2, 5):
        S.cyl((x, 4.2, 0), (x, 4.2, 3.6), 0.22, 0.2, red, seg=12)
    box(S, (0.5, 4.2, 3.8), (10.6, 2.6, 0.4), M('beam', 0x8a1a1a, 0.5))
    for k in range(6):
        w = 12.2 - k * 1.6
        box(S, (0.5, 4.2, 4.1 + k * 0.32), (w, 3.4 - k * 0.4, 0.3), green)
    for sx in (-1, 1):
        S.cyl((0.5 + sx * 6.0, 4.2, 4.1), (0.5 + sx * 6.6, 4.2, 4.8), 0.18, 0.04, green, seg=6)
    for x in (-2.5, 0.5, 3.5):
        S.sphere((x, 3.4, 3.0), 0.32, M('red_lantern', 0xe8301a, 0.5, 0, 0xff3a1a, 2.5), seg=12, rings=8, scale=(1, 1, 0.8))
    for k in range(14):
        x = -7.6 + (k % 4) * 0.45
        S.cyl((x, 2 + k * 0.25, 0), (x + 0.1, 2 + k * 0.25, 5 + (k % 3)), 0.06, 0.04, M('bamboo', 0x6aa04a, 0.6), seg=6)
    R = Rig('taro', *rig_args, clothes=CLOTHES['taro'], at=(-1.4, -0.6, 0), yaw=0.2)

    def anim(p):
        a = sn(p, 1)
        b = sn(p, 1, 0.25)
        R.pose(stand(root=((0.06 * a, 0, -0.1), (0, 0, 20 * a)), torso=(2, 0, -10 * a), head=(0, 0, -6 * a),
                     shR=(-70 + 30 * b, 30 + 20 * a, 0), elR=(-50 - 20 * b, 0, -10), shL=(-70 - 30 * b, -30 + 20 * a, 0), elL=(-50 + 20 * b, 0, 10),
                     thR=(-18, 0, 4), knR=(26, 0, 0), thL=(-18, 0, -4), knL=(26, 0, 0)))
    return R, [], anim


@vignette
def v_vera(S, rig_args):
    """Mongolian steppe: Naadam archery beside a white ger, target at the side."""
    ground(S, 16, 12, 0x9aa05a)
    for k in range(40):
        x, y = -7.5 + (k * 37 % 150) / 10, -5 + (k * 53 % 110) / 10
        cone(S, (x, y, 0), 0.18, 0.4, M('grass', 0x7a8a3a, 0.9), seg=5)
    lathe(S, (3.8, 3.2, 0), [(2.8, 0), (2.8, 1.9)], M('felt', 0xf2eee4, 0.9), seg=24)
    cone(S, (3.8, 3.2, 1.9), 3.0, 1.4, M('felt_roof', 0xf2eee4, 0.9), seg=24)
    lathe(S, (3.8, 3.2, 1.2), [(2.82, 0), (2.82, 0.25)], M('band', 0x2a5ab8, 0.6), seg=24)
    box(S, (3.8, 0.4, 0.9), (0.9, 0.1, 1.8), M('door', 0xd84a1a, 0.6))
    for k in range(4):
        mountain(S, -12 + k * 9, 30, 10, 6 + (k % 2) * 3, 0x8a9a6a)
    S.cyl((-6.5, -2.4, 0), (-6.5, -2.4, 1.4), 0.04, 0.04, M('stand', 0x6a4a2a, 0.8), seg=6)
    for k, c in enumerate((0xf2eee4, 0xd8262a, 0x2a5ab8, 0xf2c81a)):
        S.cyl((-6.5, -2.32 - k * 0.002, 1.5), (-6.5, -2.30 - k * 0.002, 1.5), 0.5 - k * 0.12, 0.5 - k * 0.12, M('target', c, 0.7), seg=18)
    R = Rig('vera', *rig_args, clothes=CLOTHES['vera'], at=(-1.5, -0.4, 0), yaw=-1.3)
    bow = piece('vera_bow', lambda Mh: (
        [Mh.cyl((0, 0, -0.65 + k * 0.13), (0, -0.05 * math.cos((k + 1) / 10 * math.pi), -0.52 + k * 0.13), 0.015, 0.015, M('bow', 0x5a2a12, 0.5), seg=5) for k in range(10)],
        Mh.cyl((0.0, 0.04, -0.65), (0.0, 0.04, 0.65), 0.003, 0.003, M('string', 0xe8e8e8, 0.5), seg=4)), parent=None)
    R.attach(bow, 'L', (0, 0, 0))
    bow.rotation_euler = (math.radians(90), 0, 0)
    arrow = piece('vera_arrow', lambda Mh: Mh.cyl((0, 0, 0), (0, -0.85, 0), 0.008, 0.008, M('arrow', 0x8a6a3a, 0.6), seg=5), parent=None)
    R.attach(arrow, 'R', (0, 0, 0))

    def anim(p):
        draw = window(p, 0.1, 0.5) * (1 - window(p, 0.72, 0.76))
        rel = window(p, 0.72, 0.8) * (1 - window(p, 0.9, 1.0))
        R.pose(stand(head=(0, 0, 0), torso=(0, 0, 0),
                     shL=(-90, -4, 0), elL=(0, 0, 0),
                     shR=(-90, 4, 90), elR=(-20 - 130 * draw + 40 * rel, 0, 0)))
        arrow.scale = (1, 1, 1) if p < 0.73 else (0.001, 0.001, 0.001)
    return R, [bow, arrow], anim


@vignette
def v_ramzi(S, rig_args):
    """Desert majlis: pouring Arabic coffee from a dallah under a Bedouin tent, dunes and palms behind."""
    ground(S, 16, 12, 0xe0c08a)
    for k in range(5):
        S.sphere((-10 + k * 6, 14 + (k % 2) * 3, -1), 5 + k % 2 * 2, M('dune', 0xe8c890, 1.0), seg=16, rings=8, scale=(1.8, 1, 0.45), half=True)
    tent = M('tent', 0x3a2a24, 0.9)
    for x in (-4.5, 1.5):
        for y in (-0.5, 3.5):
            S.cyl((x, y, 0), (x, y, 2.6), 0.06, 0.06, M('pole', 0x8a6a42, 0.7), seg=6)
    box(S, (-1.5, 1.5, 2.65), (6.6, 4.6, 0.1), tent)
    for k in range(8):
        box(S, (-1.5, 3.7, 1.4), (6.6, 0.06, 2.6), M('tent_back', 0x5a3a2a, 0.9))
    box(S, (-1.5, 1.2, 0.02), (5.6, 3.4, 0.03), M('rug', 0xa8262a, 0.9))
    for k in range(5):
        box(S, (-3.8 + k * 1.1, 3.1, 0.3), (0.9, 0.5, 0.5), M('cushion', 0x2a5a3a if k % 2 else 0xc8a050, 0.8))
    table(S, -0.4, -0.2, 0.9, 0.5, 0.25, 0x6a4a2a)
    S.cyl((-0.25, -0.2, 0.25), (-0.25, -0.2, 0.32), 0.14, 0.1, M('dates', 0x5a2a12, 0.5), seg=10)
    palm(S, 5.6, 3.2, 7)
    palm(S, -7, 4.2, 6.2)
    lantern(S, -1.5, 1.5, 1.6, 0xffb860)
    import_glb(os.path.join(HERO, 'lm_kingdom_centre.glb'), (-14, 70, 0), 0.15)
    R = Rig('ramzi', *rig_args, clothes=CLOTHES['ramzi'], at=(-1.7, 0.6, 0), yaw=0.2)
    S.sphere((-1.7, 0.7, 0.18), 0.5, M('cushion', 0x2a5a3a, 0.8), seg=12, rings=8, scale=(1, 1, 0.35))
    dallah = piece('ramzi_dallah', lambda Mh: (
        lathe(Mh, (0, 0, -0.12), [(0.06, 0), (0.1, 0.04), (0.06, 0.16), (0.07, 0.24), (0.02, 0.3)], M('brass', 0xc8a050, 0.25, 0.95), seg=12),
        Mh.cyl((0.06, 0, 0.0), (0.2, 0, 0.12), 0.015, 0.01, M('brass', 0xc8a050, 0.25, 0.95), seg=6)), parent=None)
    R.attach(dallah, 'R', (0, -0.03, 0))
    dallah.rotation_euler = (0, 0, math.radians(90))
    cup = piece('ramzi_cup', lambda Mh: Mh.cyl((0, 0, -0.025), (0, 0, 0.025), 0.03, 0.04, M('finjan', 0xf2eee4, 0.4), seg=10), parent=None)
    R.attach(cup, 'L', (0, -0.03, 0))

    def anim(p):
        pour = window(p, 0.2, 0.45) * (1 - window(p, 0.7, 0.9))
        R.pose(seated(dz=-0.62, head=(10, 0, 8), torso=(6, 0, 0),
                      thR=(-90, 0, -10), thL=(-90, 0, 10), knR=(120, 0, 0), knL=(120, 0, 0),
                      shR=(-55 - 25 * pour, 20, 0), elR=(-60 + 10 * pour, 0, 0), shL=(-45, -15, 0), elL=(-70, 0, 0)))
        dallah.rotation_euler = (math.radians(-40 * pour), 0, math.radians(90))
    return R, [dallah, cup], anim


@vignette
def v_vali(S, rig_args):
    """Dubai: a falcon on the glove, majlis pergola, palms and the glass skyline across the creek."""
    ground(S, 16, 12, 0xd8c8a8, tiles=((0xd8c8a8, 0xc8b898), 1.0))
    for k in range(9):
        h = 14 + (k * 7 % 5) * 6
        box(S, (-14 + k * 3.6, 34, h / 2), (2.4, 2.4, h), M('tower_glass', 0x8ab0c8, 0.15, 0.6))
    S.cyl((6, 40, 0), (6, 40, 70), 1.6, 0.05, M('tower_glass', 0x8ab0c8, 0.15, 0.6), seg=6)
    for x in (-5, -1, 3):
        S.cyl((x, 3.2, 0), (x, 3.2, 3), 0.12, 0.12, M('pergola', 0xf2eee4, 0.6), seg=10)
    for k in range(9):
        box(S, (-1, 1.6 + k * 0.4, 3.1), (8.4, 0.12, 0.12), M('pergola', 0xf2eee4, 0.6))
    box(S, (-1, 3.6, 0.3), (8, 0.8, 0.6), M('majlis', 0xc8b088, 0.8))
    palm(S, 6.5, 3.5, 7.5)
    palm(S, -7, 3.0, 6.8)
    R = Rig('vali', *rig_args, clothes=CLOTHES['vali'], at=(-1.5, -0.5, 0), yaw=0.4)
    falcon = piece('vali_falcon', lambda Mh: (
        Mh.sphere((0, 0, 0.14), 0.1, M('falcon', 0x6a4a2a, 0.7), seg=10, rings=7, scale=(0.8, 1.2, 1.3)),
        Mh.sphere((0, -0.06, 0.29), 0.06, M('falcon_head', 0xd8c8a8, 0.6), seg=8, rings=6),
        Mh.box((0, -0.11, 0.28), (0.02, 0.03, 0.02), M('beak', 0x2a2a2a, 0.5))), parent=None)
    R.attach(falcon, 'L', (0, 0, 0.04))
    wings = []
    for sx in (-1, 1):
        w = piece(f'vali_wing{sx}', lambda Mh, sx=sx: Mh.box((sx * 0.18, 0.02, 0), (0.34, 0.16, 0.02), M('falcon', 0x6a4a2a, 0.7)), (sx * 0.06, 0, 0.2), falcon)
        wings.append((sx, w))

    def anim(p):
        flap = max(0.0, sn(p, 6)) * window(p, 0.4, 0.45) * (1 - window(p, 0.75, 0.8))
        R.pose(stand(head=(-4, 0, 28), shL=(-48 - 12 * flap, -38, 0), elL=(-70, 0, 0), shR=(-10, 12, 0), elR=(-30, 0, 0)))
        for sx, w in wings:
            w.rotation_euler = (0, math.radians(sx * (75 - 140 * flap)), 0)
    return R, [falcon] + [w for _, w in wings], anim


@vignette
def v_puck(S, rig_args):
    """Outback: flipping burgers on the barbie, red rock behind, a surfboard against the gum tree."""
    ground(S, 16, 12, 0xc8784a)
    S.sphere((2, 36, -4), 14, M('uluru', 0xb8502a, 0.95), seg=20, rings=10, scale=(2.4, 1, 0.7), half=True)
    S.cyl((-6.2, 3, 0), (-6.0, 3, 4.5), 0.22, 0.16, M('gum', 0xe8e0d0, 0.8), seg=8)
    for k in range(5):
        S.sphere((-6 + math.cos(k) * 1.2, 3 + math.sin(k) * 0.8, 4.8 + (k % 2) * 0.5), 1.0, M('gum_leaf', 0x7a9a6a, 0.8), seg=10, rings=6)
    box(S, (-5.4, 2.4, 1.1), (0.55, 0.08, 2.2), M('surfboard', 0x2ab0d8, 0.3), 0.2)
    box(S, (-0.4, -0.6, 0.45), (1.4, 0.7, 0.9), M('bbq_brick', 0x9a5a3a, 0.9))
    box(S, (-0.4, -0.6, 0.93), (1.2, 0.6, 0.06), M('grill', 0x2a2a2a, 0.5, 0.7))
    for k in range(3):
        S.cyl((-0.8 + k * 0.4, -0.6, 0.96), (-0.8 + k * 0.4, -0.6, 1.0), 0.09, 0.09, M('patty', 0x5a2a12, 0.7), seg=10)
    box(S, (3.0, 2.6, 0.3), (0.8, 0.5, 0.6), M('esky', 0x2a6ad8, 0.5))
    box(S, (3.0, 2.6, 0.62), (0.84, 0.54, 0.06), M('esky_lid', 0xf2eee4, 0.5))
    R = Rig('puck', *rig_args, clothes=CLOTHES['puck'], at=(-1.6, 0.25, 0), yaw=-0.2)
    spatula = piece('puck_spatula', lambda Mh: (
        Mh.cyl((0, 0, 0), (0, -0.3, -0.05), 0.012, 0.012, M('steel', 0xc8ccd2, 0.3, 0.9), seg=5),
        Mh.box((0, -0.36, -0.06), (0.1, 0.12, 0.008), M('steel', 0xc8ccd2, 0.3, 0.9))), parent=None)
    R.attach(spatula, 'R', (0, -0.03, 0))
    patty = piece('puck_patty', lambda Mh: Mh.cyl((0, 0, -0.02), (0, 0, 0.02), 0.09, 0.09, M('patty', 0x5a2a12, 0.7), seg=10), (-0.8, -0.6, 0.98))

    def anim(p):
        t = (p * 2) % 1
        flick = window(t, 0.3, 0.38) * (1 - window(t, 0.45, 0.6))
        air = math.sin(math.pi * window(t, 0.35, 0.7))
        R.pose(stand(head=(18, 0, 0), torso=(10, 0, 0), shR=(-50 - 25 * flick, 20, 0), elR=(-40 - 30 * flick, 0, 0), shL=(-10, -25, 0), elL=(-90, 0, -40)))
        patty.location = (-0.8, -0.6, 0.98 + 0.55 * air)
        patty.rotation_euler = (math.pi * window(t, 0.35, 0.7) * 2, 0, 0)
    return R, [spatula, patty], anim


# ============================================================ AMERICAS

@vignette
def v_rook(S, rig_args):
    """Banff: splitting firewood outside a log cabin, pines and snowy peaks."""
    ground(S, 16, 12, 0x6a8a4a)
    log = M('log', 0x8a5a32, 0.85)
    for k in range(10):
        S.cyl((-8, 4.4, 0.2 + k * 0.38), (8, 4.4, 0.2 + k * 0.38), 0.2, 0.2, log, seg=10)
    box(S, (0, 5.4, 4.6), (17, 3.4, 0.3), M('roof', 0x3a3a3e, 0.7))
    windows(S, -5, 5, 4.4, 1.8, 1, 3, 0xffd08a, frame=0x8a2a1a, w=1.0, h=1.0)
    for k in range(6):
        pine(S, -14 + k * 5.5, 9 + (k % 2) * 3, 9 + (k % 3) * 2)
    for k in range(3):
        mountain(S, -16 + k * 16, 40, 16, 22, 0x6a7080, snow=True)
    for i in range(5):
        for j in range(4):
            S.cyl((5.0, 2.6 - i * 0.3, 0.15 + j * 0.3), (6.6, 2.6 - i * 0.3, 0.15 + j * 0.3), 0.14, 0.14, log, seg=8)
    # A felled-tree trunk standing at chopping height, notched where the axe lands.
    S.cyl((-0.45, -0.3, 0), (-0.45, -0.3, 1.7), 0.22, 0.2, M('stump', 0x6a4424, 0.9), seg=16)
    S.cyl((-0.45, -0.3, 1.7), (-0.45, -0.3, 1.74), 0.2, 0.17, M('cut', 0xd8b07a, 0.8), seg=16)
    R = Rig('rook', *rig_args, clothes=CLOTHES['rook'], at=(-1.3, -0.3, 0), yaw=math.pi / 2, mocap=[('ual2', 'TreeChopping_Loop', 4)])
    axe = piece('rook_axe', lambda Mh: (
        Mh.cyl((0, 0.1, 0), (0, -0.8, 0), 0.025, 0.022, M('handle', 0xc89a5a, 0.6), seg=6),
        Mh.box((0, -0.82, -0.08), (0.03, 0.12, 0.2), M('axehead', 0x8a8e96, 0.3, 0.9))), parent=None)
    R.attach(axe, 'R', (0.06, 0, 0))

    def anim(p):
        t = (p * 2) % 1
        down = window(t, 0.45, 0.55) * (1 - window(t, 0.75, 1.0))
        up = 1 - down
        R.pose(stand(torso=(35 * down, 0, 0), head=(10 * down, 0, 0),
                     shR=(-170 * up - 60 * down, 10, 0), elR=(-20 * up, 0, 0), shL=(-170 * up - 60 * down, -10, 0), elL=(-20 * up, 0, 0),
                     thR=(-10 * down, 0, 0), knR=(15 * down, 0, 0), thL=(-10 * down, 0, 0), knL=(15 * down, 0, 0)))
        axe.rotation_euler = (math.radians(-20), 0, 0) if R.clips else (math.radians(-90 + 70 * down), 0, 0)
    return R, [axe], anim


@vignette
def v_gena(S, rig_args):
    """Arenal rainforest: a siesta in a hammock between palms, a toucan keeping watch."""
    ground(S, 16, 12, 0x4f7a32)
    for k in range(10):
        x = -7.5 + k * 1.6
        S.sphere((x, 4.4 + (k % 3) * 0.6, 1.0), 1.4, M('jungle', 0x2f6a2a if k % 2 else 0x3f8a32, 0.8), seg=10, rings=7)
    for k in range(6):
        pine(S, -10 + k * 4.5, 8, 10, 0x2a5a2a)
    palm(S, -4.5, 0.2, 5.2, 0.05)
    palm(S, 0.6, 0.2, 5.4, 0.05)
    box(S, (5.2, -1, 0.15), (3.2, 2.6, 0.3), M('deck', 0x8a6a42, 0.7))
    branch = M('branch', 0x5a3a1e, 0.9)
    S.cyl((5.5, 3.2, 0), (5.5, 3.2, 2.6), 0.12, 0.1, branch, seg=8)
    S.cyl((5.5, 3.2, 2.5), (6.4, 3.0, 2.7), 0.06, 0.05, branch, seg=6)
    R = Rig('gena', *rig_args, clothes=CLOTHES['gena'], at=(-1.95, 0.2, 0), yaw=0.0)
    hammock = piece('gena_hammock', lambda Mh: Mh.grid(
        [[Vector((x, math.cos(a) * 0.5, -math.sin(a) * 0.22 * (1 - (x / 2.6) ** 2) - 0.25 * (1 - (x / 2.6) ** 2))) for a in [math.pi * i / 8 for i in range(9)]] for x in [-2.6 + k * 0.52 for k in range(11)]],
        M('hammock', 0xd8483a, 0.8, double=True), closed_u=False), (-1.95, 0.2, 1.25))
    R.parts['hips'].parent = hammock
    hat = piece('gena_hat', lambda Mh: (
        Mh.cyl((0, 0, 0), (0, 0, 0.02), 0.26, 0.26, M('straw', 0xd8b86a, 0.8), seg=16),
        Mh.sphere((0, 0, 0.02), 0.13, M('straw', 0xd8b86a, 0.8), seg=12, rings=6, half=True)), parent=None)
    hat.parent = R.parts['head']
    hat.location = (0, -0.16, 0.2)
    hat.rotation_euler = (math.radians(90), 0, 0)
    toucan = piece('gena_toucan', lambda Mh: (
        Mh.sphere((0, 0, 0), 0.12, M('toucan', 0x141414, 0.6), seg=10, rings=7, scale=(0.8, 1, 1.3)),
        Mh.sphere((0, -0.04, 0.12), 0.07, M('toucan_chest', 0xf2c81a, 0.6), seg=8, rings=6),
        Mh.cyl((0, -0.06, 0.16), (0, -0.25, 0.14), 0.04, 0.015, M('beak', 0xf28a1a, 0.5), seg=6)), (6.2, 3.0, 2.85))

    def anim(p):
        sway = sn(p, 1)
        breathe = sn(p, 2)
        hammock.rotation_euler = (0, math.radians(7 * sway), 0)
        R.pose(stand(root=((0, 0, 0), (0, 0, 0)), torso=(2 * breathe, 0, 0),
                     shR=(-160, 25, 0), elR=(-130, 0, 0), shL=(-160, -25, 0), elL=(-130, 0, 0), thL=(-15, 0, 0), knL=(25, 0, 0)))
        R.parts['hips'].location = (0.35, 0.0, -0.3)
        R.parts['hips'].rotation_euler = (math.radians(-90), 0, math.radians(90))
        toucan.rotation_euler = (math.radians(12 * max(0, sn(p, 2, 0.1))), 0, math.radians(25 * sn(p, 1)))
    return R, [hammock, toucan], anim


@vignette
def v_kayo(S, rig_args):
    """Oaxaca: swinging at a star piñata under papel picado, pastel houses behind."""
    ground(S, 16, 12, 0xc8b49c, tiles=((0xc8b49c, 0xb8a48c), 0.7))
    cols = [0xf2a541, 0x5bc0be, 0xe85d75, 0x9b5de5, 0x77c66e]
    for k in range(5):
        box(S, (-6.4 + k * 3.2, 4.6, 2.4), (3.2, 1.0, 4.8), M('house', cols[k], 0.85))
        box(S, (-6.4 + k * 3.2, 4.08, 1.1), (1.0, 0.06, 2.2), M('door', 0x5a3a1e, 0.6))
    for row in range(3):
        flags_string(S, (-7.5, 2.8 - row * 1.4, 4.8), (7.5, 2.8 - row * 1.4, 4.8), [0xe8306a, 0xf2a541, 0x5bc0be, 0x9b5de5, 0x77c66e], n=20, sag=0.6)
    for x in (-6.8, 6.6):
        S.cyl((x, 0, 0), (x, 0, 4.9), 0.08, 0.08, M('pole', 0x6a4a2a, 0.7))
    for k in range(4):
        x = 4.6 + k * 0.6
        S.cyl((x, 2.4, 0), (x, 2.4, 0.4), 0.18, 0.22, M('pot', 0xb85a3a, 0.8), seg=10)
        S.cyl((x, 2.4, 0.4), (x, 2.4, 1.1 + k % 2 * 0.4), 0.09, 0.08, M('cactus', 0x3a7a3a, 0.7), seg=8)
    pinata = piece('kayo_pinata', lambda Mh: (
        Mh.cyl((0, 0, 0), (0, 0, -1.4), 0.006, 0.006, M('rope', 0xd8c8a0, 0.8), seg=4),
        Mh.sphere((0, 0, -1.6), 0.25, M('pinata', 0xe8306a, 0.7), seg=12, rings=8),
        [Mh.cyl((0, 0, -1.6), (math.cos(a) * 0.55, 0, -1.6 + math.sin(a) * 0.55), 0.12, 0.02, M('pinata_cone', [0xf2a541, 0x5bc0be, 0x9b5de5][k % 3], 0.7), seg=8)
         for k, a in enumerate([math.tau * i / 5 + 0.3 for i in range(5)])]), (-0.5, -0.9, 3.9))
    R = Rig('kayo', *rig_args, clothes=CLOTHES['kayo'], at=(-1.7, -0.2, 0), yaw=0.6,
            mocap=[('ual2', 'Sword_Regular_A', 1), ('ual2', 'Sword_Regular_A_Rec', 1), ('ual2', 'Sword_Regular_B', 1),
                   ('ual2', 'Sword_Regular_B_Rec', 1), ('ual2', 'Sword_Regular_A', 1), ('ual2', 'Sword_Regular_A_Rec', 1)])
    stick = piece('kayo_stick', lambda Mh: Mh.cyl((0, 0.15, 0), (0, -0.9, 0), 0.025, 0.025, M('stick', 0x8a6a3a, 0.7), seg=6), parent=None)
    R.attach(stick, 'R', (0.04, 0, 0))

    def anim(p):
        t = (p * 2) % 1
        sw = window(t, 0.35, 0.5) * (1 - window(t, 0.6, 0.95))
        hit = window(t, 0.45, 0.5)
        R.pose(stand(root=((0, 0, 0), (0, 0, 35 - 70 * sw)), torso=(6, 0, 25 - 50 * sw), head=(-10, 0, 0),
                     shR=(-110, 20 + 25 * (1 - sw), 0), elR=(-40, 0, 0), shL=(-110, -10, 0), elL=(-60, 0, 0),
                     thR=(-10, 0, 0), knR=(15, 0, 0)))
        stick.rotation_euler = (0, 0, 0) if R.clips else (math.radians(-30), 0, 0)
        pinata.rotation_euler = (math.radians(10 * hit * sn(p, 2, 0.25)), math.radians(14 * hit * sn(p, 2)), math.tau * p)
    return R, [stick, pinata], anim


@vignette
def v_cruz(S, rig_args):
    """Rio: keepy-uppy on the Copacabana wave pavement, favela colours climbing the hill."""
    ground(S, 16, 12, 0xf2eee4)
    for i in range(40):
        x = -8 + i * 0.4
        for j in range(30):
            y = -6 + j * 0.4
            if math.sin(x * 1.2 + math.sin(y * 0.9) * 1.5) > 0.35:
                box(S, (x + 0.2, y + 0.2, 0.003), (0.4, 0.4, 0.006), M('wave', 0x1a1a1a, 0.6))
    cols = [0xf2c81a, 0xe85d75, 0x5bc0be, 0x77c66e, 0xf28a3a, 0x9b5de5, 0xf2eee4]
    for k in range(30):
        x = -10 + (k * 7 % 20) * 1.1
        z = (k % 5) * 2.4
        box(S, (x, 9 + (k % 5) * 2.2, 1.2 + z), (2.2, 2, 2.4), M('favela', cols[k % len(cols)], 0.85))
    mountain(S, 0, 18, 14, 14, 0x3f7a3a)
    palm(S, -6.8, 2.4, 7)
    palm(S, 6.6, 3.2, 6.4)
    S.cyl((5, -0.5, 0), (5, -0.5, 2.4), 0.03, 0.03, M('pole', 0xd8d8d8, 0.5))
    S.cyl((5, -0.5, 2.3), (5, -0.5, 2.5), 1.2, 0.02, M('umbrella', 0xe8306a, 0.6), seg=10)
    R = Rig('cruz', *rig_args, clothes=CLOTHES['cruz'], at=(-1.6, -0.4, 0), yaw=0.2)
    ball = piece('cruz_ball', lambda Mh: (
        Mh.sphere((0, 0, 0), 0.11, M('ball', 0xf6f6f2, 0.4), seg=12, rings=8),
        [Mh.sphere((math.cos(a) * 0.1, math.sin(a) * 0.1, (k % 2 - 0.5) * 0.08), 0.035, M('ball_patch', 0x141414, 0.4), seg=6, rings=4) for k, a in enumerate([math.tau * i / 6 for i in range(6)])]), (-1.6, -0.75, 0.6))

    def anim(p):
        t = (p * 3) % 1
        kick = math.sin(math.pi * window(t, 0.0, 0.25)) if t < 0.25 else 0
        R.pose(stand(head=(25, 0, 0), torso=(8, 0, 0), shR=(-20, 40, 0), elR=(-30, 0, 0), shL=(-20, -40, 0), elL=(-30, 0, 0),
                     thR=(-70 * kick, 0, 0), knR=(60 * kick, 0, 0), thL=(-8, 0, 0), knL=(10, 0, 0)))
        h = math.sin(math.pi * t)
        ball.location = (-1.68, -0.7, 0.35 + 1.25 * h)
        ball.rotation_euler = (math.tau * p * 3, 0, 0)
    return R, [ball], anim


@vignette
def v_zane(S, rig_args):
    """Route 66: shooting hoops on a desert street court, mesas and a neon motel sign behind."""
    ground(S, 16, 12, 0x5a5a60)
    lm = M('court_line', 0xf2eee4, 0.6)
    box(S, (-1, 2.5, 0.005), (4.8, 0.08, 0.01), lm)
    for k in range(16):
        a = math.pi * k / 15
        box(S, (-1 + math.cos(a) * 2.4, 2.5 - math.sin(a) * 2.4, 0.005), (0.3, 0.08, 0.01), lm, a + math.pi / 2)
    for k in range(4):
        S.cyl((-14 + k * 9, 40, -1), (-14 + k * 9, 40, 9 + (k % 2) * 6), 7 + k % 2 * 3, 6 + k % 2 * 2, M('mesa', 0xb8562e, 0.95), seg=9)
    fence = M('fence', 0x8a8e96, 0.4, 0.8)
    for k in range(9):
        S.cyl((-8 + k * 2, 5.4, 0), (-8 + k * 2, 5.4, 3.2), 0.04, 0.04, fence, seg=6)
    box(S, (0, 5.4, 1.6), (16, 0.02, 3.2), M('chainlink', 0x9aa0a8, 0.5, 0.6))
    S.cyl((-1, 4.4, 0), (-1, 4.4, 3.4), 0.08, 0.08, M('hoop_pole', 0x2a2a2a, 0.5, 0.5))
    box(S, (-1, 4.15, 3.5), (1.8, 0.06, 1.1), M('backboard', 0xf2f6fa, 0.3))
    lathe(S, (-1, 3.75, 3.05), [(0.23, 0), (0.23, 0.03)], M('rim', 0xe8501a, 0.4, 0.6), seg=16)
    box(S, (5.6, 4.6, 5.5), (3.2, 0.3, 1.4), M('neon', 0xff4f8b, 0.4, 0, 0xff4f8b, 6.0))
    box(S, (5.6, 4.62, 4.6), (2.4, 0.3, 0.5), M('neon2', 0x3ff2ff, 0.4, 0, 0x3ff2ff, 6.0))
    S.cyl((5.6, 4.8, 0), (5.6, 4.8, 4.4), 0.1, 0.1, M('pole', 0x2a2a2a, 0.5))
    R = Rig('zane', *rig_args, clothes=CLOTHES['zane'], at=(-1.2, -0.8, 0), yaw=math.pi)
    ball = piece('zane_ball', lambda Mh: Mh.sphere((0, 0, 0), 0.12, M('basketball', 0xe8701a, 0.6), seg=12, rings=8), (-1.2, -1.1, 0.8))

    def anim(p):
        dribble = p < 0.45
        shoot = window(p, 0.45, 0.55) * (1 - window(p, 0.65, 0.8))
        jump = math.sin(math.pi * window(p, 0.45, 0.65))
        R.pose(stand(root=((0, 0, 0.25 * jump), (0, 0, 0)), head=(-15 * shoot, 0, 0),
                     shR=(-40 - 130 * shoot, 15, 0), elR=(-60 + 40 * shoot, 0, 0), shL=(-20 - 130 * shoot, -15, 0), elL=(-40 + 30 * shoot, 0, 0),
                     thR=(-20 * (1 - jump) if dribble else 0, 0, 0), knR=(25 if dribble else 0, 0, 0), thL=(-20 if dribble else 0, 0, 0), knL=(25 if dribble else 0, 0, 0)))
        if dribble:
            b = abs(math.sin(math.pi * p * 6 / 0.45 * 0.45))
            ball.location = (-1.45, -1.05, 0.12 + 0.75 * b)
        else:
            t = window(p, 0.6, 0.85)
            start, rim = Vector((-1.2, -0.95, 2.4)), Vector((-1, 3.75, 3.1))
            pos = start.lerp(rim, t) + Vector((0, 0, 1.6 * math.sin(math.pi * t)))
            if p > 0.85:
                f = window(p, 0.85, 1.0)
                pos = rim.lerp(Vector((-1.45, -1.05, 0.5)), f) + Vector((0, 0, -0.8 * math.sin(math.pi * f)))
            ball.location = pos
    return R, [ball], anim


# ============================================================ build / export

def export_glb(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{name}.glb')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_animations=True, export_animation_mode='SCENE', export_force_sampling=True,
                              export_frame_range=True, export_vertex_color='ACTIVE',
                              export_image_format='WEBP', export_image_quality=82)
    tris = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == 'MESH')
    print(f'PADDOCK {name}: {os.path.getsize(path) // 1024} KB, ~{tris} faces')


def preview(name, focus):
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.lens = 32
    cam.location = (1.6, -11.5, 3.2)
    cam.rotation_euler = (math.radians(80), 0, math.radians(4))
    sc.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2
    sun.data.color = (1.0, 0.8, 0.62)
    sun.rotation_euler = (math.radians(60), math.radians(10), math.radians(-35))
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.62, 0.45, 0.55, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    sc.world = w
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 16
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 800, 450
    sc.view_settings.view_transform = 'AgX'
    sc.frame_set(30)
    sc.render.filepath = os.path.join(PREVIEW, f'paddock-{name}.png')
    bpy.ops.render.render(write_still=True)
    # Close-up on the driver, as the garage camera frames it.
    target = Vector(focus) + Vector((0.9, 0, 0.95))
    cam.location = target + Vector((1.6, -4.6, 0.7))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 35
    sc.render.filepath = os.path.join(PREVIEW, f'paddock-{name}-close.png')
    bpy.ops.render.render(write_still=True)


def build(did):
    reset()
    reset_mats()
    look, paint, accent = DRIVERS[did]
    S = Mesh(f'set_{did}')
    R, props, anim = V[did](S, (look, paint, accent))
    S.build(smooth_angle=40)
    if surfaces.available():
        surfaces.texturize(list(bpy.context.scene.objects))
    bake(anim, list(R.parts.values()) + props)
    if hasattr(R, 'bake_bones'):
        R.bake_bones((0, LOOP, STEP))
    export_glb(did)
    if PREVIEW:
        preview(did, R.base)


for did in (ONLY or list(V)):
    build(did)
print('done')
