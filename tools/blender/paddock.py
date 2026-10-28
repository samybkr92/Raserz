"""Driver paddock: one pit-garage bay per driver -> public/models/paddock/<id>.glb.

Every bay (16 x 12 m) is the same modern pit garage — concrete floor, a back wall with a roller shutter and an LED
strip in the driver's colour, tyre stacks and a tool cabinet — and the driver is busy with their own thing in it
(sim rig, heavy bag, DJ set, coffee...), moving with motion capture. Nobody wears national dress or does a national
tradition: the drivers are defined by what they do. The game parks the driver's car on the right of the bay
(Blender x +3.5..+6) and lines the bays up as the garage.

Usage: blender -b --python tools/blender/paddock.py -- OUT_DIR [PREVIEW_DIR] [id ...]
"""
import math
import os
import re
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Mesh, reset  # noqa: E402
import paddock_kit  # noqa: E402
from paddock_kit import M, Rig, bake, box, cone, ground, lathe, piece, reset_mats, sn, stool, table, window  # noqa: E402
import human  # noqa: E402
import surfaces  # noqa: E402
if os.path.isdir(human.DATA):
    # MakeHuman people (CC0 data, see tools/fetch_makehuman.sh); without the data the blocky Rig is used.
    from paddock_kit import HumanRig as Rig  # noqa: E402,F811
from paddock_kit import STEP  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/paddock'
PREVIEW = argv[1] if len(argv) > 1 and not argv[1].isidentifier() else None
ONLY = [a for a in argv[2 if PREVIEW else 1:]]
ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
FPS = 24

# Mocap clip lengths in seconds (Quaternius UAL 1 and 2): each bay loops over its clips at their natural speed.
CLIP_S = {
    'Fixing_Kneeling': 5.2, 'Idle_FoldArms_Loop': 2.5, 'Driving_Loop': 1.67, 'Push_Loop': 2.67, 'Dance_Loop': 1.0,
    'Punch_Jab': 0.87, 'Punch_Cross': 1.0, 'Melee_Hook': 0.47, 'Melee_Hook_Rec': 0.6, 'Crouch_Idle_Loop': 2.93,
    'Sitting_Talking_Loop': 2.93, 'TreeChopping_Loop': 0.97, 'Chest_Open': 1.37, 'PickUp_Table': 0.83, 'Idle_Loop': 2.5,
    'Idle_Talking_Loop': 2.93, 'Idle_Rail_Loop': 2.5, 'Idle_Rail_Call': 2.5, 'Interact': 2.0, 'Jump_Start': 1.33,
    'Jump_Land': 1.27, 'Sword_Idle': 1.67, 'Sword_Regular_A': 0.43, 'Sword_Regular_A_Rec': 0.97, 'Sword_Regular_B': 0.53,
    'Sword_Regular_B_Rec': 1.03, 'OverhandThrow': 1.33, 'Consume': 1.33, 'Idle_Torch_Loop': 1.27,
    'Idle_Lantern_Loop': 2.5, 'Idle_TalkingPhone_Loop': 2.93,
}


def colours():
    """Each driver's paint and glow colours, straight from the game roster (src/data/roster.ts)."""
    src = open(os.path.join(ROOT, 'src', 'data', 'roster.ts')).read()
    out = {}
    for m in re.finditer(r"id: '([a-z]+)', name:.*?colors: \{ paint: (0x[0-9a-f]+), accent: (0x[0-9a-f]+), glow: (0x[0-9a-f]+) \}", src, re.S):
        out[m.group(1)] = (int(m.group(2), 16), int(m.group(3), 16), int(m.group(4), 16))
    return out


COLOURS = colours()
B = {}


def bay_scene(fn):
    B[fn.__name__[4:]] = fn
    return fn


def stand(**kw):
    d = {'shR': (0, 7, 0), 'shL': (0, -7, 0)}
    d.update(kw)
    return d


# ============================================================ the pit garage

def tyre(S, c, r=0.33, w=0.25, axis='z', m=None):
    """A tyre with its rim: lying flat (axis z) or standing on its tread (axis x / y)."""
    m = m or M('tyre', 0x141416, 0.85)
    x, y, z = c
    d = {'z': Vector((0, 0, w / 2)), 'x': Vector((w / 2, 0, 0)), 'y': Vector((0, w / 2, 0))}[axis]
    a, b = Vector(c) - d, Vector(c) + d
    S.cyl(a, b, r, r, m, seg=20)
    rim = M('rim', 0x9aa0a8, 0.25, 0.9)
    S.cyl(a - d * 0.02, b + d * 0.02, r * 0.62, r * 0.62, rim, seg=16)


def bay(S, glow):
    """Concrete floor with a glossy epoxy bay, charcoal back wall, roller shutter, LED strip and lights, side
    partitions, tool cabinet, tyre stacks and a timing screen."""
    ground(S, 16, 12, 0x6a6c70)
    box(S, (0, 0.8, 0.004), (15.2, 7.0, 0.008), M('epoxy', 0x2a2c31, 0.28))
    white = M('line', 0xe8e8e4, 0.6)
    box(S, (0, -2.72, 0.01), (15.2, 0.09, 0.012), white)
    for x in (-7.55, 7.55):
        box(S, (x, 0.8, 0.01), (0.09, 7.0, 0.012), white)
    # Back wall: charcoal panels with seams, an LED strip in the driver's colour and two light bars.
    box(S, (0, 4.45, 2.4), (16, 0.3, 4.8), M('wall', 0x3a3c41, 0.85))
    seam = M('seam', 0x24262a, 0.7)
    for k in range(9):
        box(S, (-8 + k * 2, 4.29, 2.4), (0.04, 0.03, 4.8), seam)
    box(S, (0, 4.28, 3.55), (16, 0.04, 0.12), M('ledstrip', glow, 0.4, 0, glow, 4.0))
    for x in (-4.2, 4.2):
        box(S, (x, 4.26, 4.25), (4.6, 0.08, 0.07), M('lightbar', 0xffffff, 0.3, 0, 0xf4f8ff, 7.0))
    # Roller shutter, half up: ribbed steel above a dark opening.
    door = M('steel', 0x8c9096, 0.45, 0.6)
    box(S, (-3.0, 4.27, 1.4), (3.8, 0.04, 2.8), M('opening', 0x0c0d0f, 0.9))
    for k in range(14):
        box(S, (-3.0, 4.24, 2.0 + k * 0.1), (3.8, 0.05, 0.075), door)
    box(S, (-3.0, 4.2, 1.96), (3.9, 0.08, 0.08), M('steel', 0x8c9096, 0.45, 0.6))
    # Side partitions between the bays.
    for x in (-7.95, 7.95):
        box(S, (x, 1.4, 1.5), (0.1, 6.0, 3.0), M('partition', 0x2e3035, 0.7))
        box(S, (x, 1.4, 3.02), (0.14, 6.0, 0.06), M('ledstrip', glow, 0.4, 0, glow, 4.0))
    # Timing screen on the wall.
    box(S, (1.6, 4.27, 2.5), (1.7, 0.05, 0.95), M('screen_frame', 0x0a0a0c, 0.4))
    box(S, (1.6, 4.24, 2.5), (1.58, 0.03, 0.84), M('screen', 0x0a1830, 0.3, 0, 0x163a6a, 1.6))
    bar = M('screen_text', 0xffffff, 0.3, 0, 0xdfe8ff, 2.5)
    for k in range(6):
        box(S, (1.25, 4.215, 2.82 - k * 0.12), (0.62, 0.02, 0.05), bar)
        box(S, (2.05, 4.215, 2.82 - k * 0.12), (0.34, 0.02, 0.05), bar)
    # Tool cabinet and tyre stacks along the right wall, clear of the parked car.
    cab = M('cabinet', 0x1b1c20, 0.35, 0.5)
    box(S, (6.4, 3.85, 0.55), (1.6, 0.6, 1.1), cab)
    for k in range(5):
        box(S, (6.4, 3.54, 0.2 + k * 0.2), (1.5, 0.02, 0.012), M('steel', 0x8c9096, 0.45, 0.6))
    box(S, (6.4, 3.85, 1.12), (1.62, 0.62, 0.04), M('steel', 0x8c9096, 0.45, 0.6))
    for x, y, n in ((7.1, 2.2, 4), (6.3, 2.2, 3), (-7.1, 3.6, 4)):
        for k in range(n):
            tyre(S, (x, y, 0.13 + k * 0.26))


# ============================================================ the drivers

def hero_wheel(S, at):
    """A wheel on a low stand with the tools spread round it."""
    x, y = at
    box(S, (x, y, 0.12), (0.7, 0.7, 0.24), M('stand', 0x6a6e74, 0.5, 0.4))
    tyre(S, (x, y, 0.37), r=0.34, w=0.26)
    box(S, (x + 0.55, y + 0.35, 0.02), (0.5, 0.05, 0.03), M('steel', 0x8c9096, 0.45, 0.6), rot_z=0.4)


def toolbox(S, at, colour):
    x, y = at
    box(S, (x, y, 0.22), (0.62, 0.34, 0.44), M('toolbox', colour, 0.35, 0.3))
    box(S, (x, y - 0.06, 0.48), (0.62, 0.22, 0.06), M('toolbox', colour, 0.35, 0.3))
    for k in range(3):
        box(S, (x, y - 0.175, 0.1 + k * 0.12), (0.5, 0.01, 0.015), M('steel', 0x8c9096, 0.45, 0.6))


def jack(S, at):
    x, y = at
    box(S, (x, y, 0.07), (0.3, 0.9, 0.1), M('jack', 0x1b1c20, 0.5, 0.4))
    S.cyl((x, y - 0.4, 0.1), (x, y - 0.75, 0.75), 0.02, 0.02, M('steel', 0x8c9096, 0.45, 0.6), seg=6)


@bay_scene
def bay_leo(S, rig):
    """Leo works on the car: kneeling at a wheel, tools out."""
    hero_wheel(S, (-0.75, -0.55))
    toolbox(S, (-2.6, 0.4), 0x1f4fd8)
    jack(S, (0.4, 0.2))
    R = Rig('leo', *rig, at=(-1.45, -0.55, 0), yaw=math.pi / 2, mocap=[('ual1', 'Fixing_Kneeling', 1)])
    return R, [], lambda p: R.pose(stand(thR=(-90, 0, 0), knR=(90, 0, 0), knL=(110, 0, 0)))


@bay_scene
def bay_eva(S, rig):
    """Eva works on the car: kneeling at a wheel, laptop on the trolley reading the telemetry."""
    hero_wheel(S, (-2.35, -0.5))
    toolbox(S, (-0.4, 0.6), 0xd81f4f)
    box(S, (-3.4, 0.6, 0.45), (0.8, 0.5, 0.9), M('trolley', 0x2e3035, 0.5, 0.4))
    box(S, (-3.4, 0.6, 0.92), (0.42, 0.3, 0.02), M('laptop', 0x1a1a1e, 0.4, 0.3))
    box(S, (-3.4, 0.74, 1.06), (0.42, 0.02, 0.28), M('screen', 0x0a1830, 0.3, 0, 0x2a5aa8, 2.0))
    R = Rig('eva', *rig, at=(-1.65, -0.5, 0), yaw=-math.pi / 2, mocap=[('ual1', 'Fixing_Kneeling', 1)])
    return R, [], lambda p: R.pose(stand(thR=(-90, 0, 0), knR=(90, 0, 0), knL=(110, 0, 0)))


@bay_scene
def bay_samy(S, rig):
    """Samy, arms folded beside his car, sizing up the field."""
    box(S, (-2.4, 3.9, 0.45), (2.4, 0.5, 0.9), M('cabinet', 0x1b1c20, 0.35, 0.5))
    R = Rig('samy', *rig, at=(1.4, -1.7, 0), yaw=-0.25, mocap=[('ual2', 'Idle_FoldArms_Loop', 2)])
    return R, [], lambda p: R.pose(stand(shR=(-40, 20, 60), elR=(-100, 0, 0), shL=(-40, -20, -60), elL=(-100, 0, 0)))


@bay_scene
def bay_teko(S, rig):
    """Teko runs laps on a sim rig: bucket seat, wheel, pedals and three screens."""
    frame = M('steel', 0x2a2c30, 0.45, 0.6)
    box(S, (-1.55, -0.5, 0.06), (1.9, 0.6, 0.06), frame)
    box(S, (-2.0, -0.5, 0.3), (0.5, 0.5, 0.42), M('seat', 0x141416, 0.6))
    box(S, (-2.28, -0.5, 0.75), (0.1, 0.5, 0.75), M('seat', 0x141416, 0.6))
    box(S, (-0.95, -0.5, 0.55), (0.08, 0.08, 0.95), frame)
    S.cyl((-1.12, -0.5, 0.86), (-1.18, -0.5, 0.86), 0.17, 0.17, M('wheel_rim', 0x1a1a1e, 0.4), seg=18)
    box(S, (-0.75, -0.5, 0.12), (0.2, 0.4, 0.12), M('pedals', 0x8c9096, 0.4, 0.6))
    # Three screens wrapped round the driver: the side ones hinge on the centre one's edges, turned in by 20 degrees.
    scr = M('screen', 0x0a1830, 0.3, 0, 0x3a7ad8, 2.6)
    box(S, (-0.15, -0.5, 1.15), (0.04, 0.6, 0.36), scr)
    for k in (-1, 1):
        th = 0.35 * k
        box(S, (-0.15 - 0.3 * math.sin(abs(th)), -0.5 + k * (0.3 + 0.3 * math.cos(th)), 1.15), (0.04, 0.6, 0.36), scr, rot_z=th)
    box(S, (-0.15, -0.5, 0.48), (0.08, 0.08, 0.95), frame)
    R = Rig('teko', *rig, at=(-1.85, -0.5, 0), yaw=math.pi / 2, mocap=[('ual1', 'Driving_Loop', 3)])
    return R, [], lambda p: R.pose(stand(root=((0, 0, -0.45), (0, 0, 0)), thR=(-90, 0, 0), thL=(-90, 0, 0), knR=(80, 0, 0), knL=(80, 0, 0),
                                         shR=(-70, 10, 0), elR=(-40, 0, 0), shL=(-70, -10, 0), elL=(-40, 0, 0)))


@bay_scene
def bay_rook(S, rig):
    """Rook pushes a stack of tyres across the pit."""
    for k in range(5):
        tyre(S, (-1.0, -0.4, 0.13 + k * 0.26), r=0.34)
    R = Rig('rook', *rig, at=(-1.75, -0.4, 0), yaw=math.pi / 2, mocap=[('ual1', 'Push_Loop', 2)])
    return R, [], lambda p: R.pose(stand(torso=(20, 0, 0), shR=(-80, 0, 0), shL=(-80, 0, 0)))


@bay_scene
def bay_mila(S, rig):
    """Mila dances to the DJ set: decks on a booth, two speakers, a light bar."""
    table(S, -1.6, 1.3, w=1.9, d=0.7, h=0.95, color=0x1b1c20)
    deck = M('deck', 0x2a2c30, 0.4, 0.3)
    platters = []
    for x in (-2.15, -1.05):
        box(S, (x, 1.3, 0.99), (0.5, 0.45, 0.06), deck)
        platters.append(piece('mila_platter', lambda Mh: (
            Mh.cyl((0, 0, 0), (0, 0, 0.012), 0.16, 0.16, M('vinyl', 0x101012, 0.2), seg=20),
            Mh.box((0.1, 0, 0.016), (0.08, 0.02, 0.01), M('label', 0xffffff, 0.4))), (x, 1.3, 1.02)))
    box(S, (-1.6, 1.3, 1.0), (0.32, 0.38, 0.08), M('mixer', 0x1a1a1e, 0.4, 0.3))
    for x in (-3.3, 0.1):
        box(S, (x, 1.5, 0.75), (0.55, 0.5, 1.5), M('speaker', 0x141416, 0.6))
        for z in (0.45, 1.1):
            S.cyl((x, 1.24, z), (x, 1.22, z), 0.18 if z < 1 else 0.1, 0.18 if z < 1 else 0.1, M('cone', 0x2a2a2e, 0.5), seg=16)
    R = Rig('mila', *rig, at=(-1.6, -0.55, 0), mocap=[('ual1', 'Dance_Loop', 5)])

    def anim(p):
        for pl in platters:
            pl.rotation_euler = (0, 0, -math.tau * 3 * p)
        R.pose(stand(root=((0, 0, 0.03 * abs(sn(p, 5))), (0, 0, 12 * sn(p, 2.5))), shR=(-150, 20, 0), shL=(-40, -20, 0), elL=(-60, 0, 0)))
    return R, platters, anim


@bay_scene
def bay_ox(S, rig):
    """Ox boxes a heavy bag hanging from a steel frame."""
    box(S, (-1.3, -0.6, 0.012), (3.0, 2.6, 0.024), M('mat', 0x2a2a30, 0.9))
    gm = M('steel', 0x3a3e46, 0.4, 0.8)
    box(S, (-1.0, 0.1, 2.65), (0.12, 1.6, 0.12), gm)
    S.cyl((-1.0, 0.85, 0), (-1.0, 0.85, 2.65), 0.06, 0.06, gm)
    bag = piece('ox_bag', lambda Mh: (
        Mh.cyl((0, 0, -0.3), (0, 0, -1.25), 0.2, 0.2, M('bag', 0x8a1a1a, 0.6), seg=14),
        Mh.cyl((0, 0, 0), (0, 0, -0.3), 0.01, 0.01, M('chain', 0x8a8a8a, 0.4, 0.9), seg=4)), (-1.0, -0.6, 2.6))
    R = Rig('ox', *rig, at=(-1.75, -0.6, 0), yaw=math.pi / 2,
            mocap=[('ual1', 'Punch_Jab', 1), ('ual1', 'Punch_Cross', 1), ('ual2', 'Melee_Hook', 1), ('ual2', 'Melee_Hook_Rec', 1),
                   ('ual1', 'Punch_Jab', 1), ('ual1', 'Punch_Cross', 1)])

    def anim(p):
        hit = max(0.0, sn(p, 6)) ** 2
        bag.rotation_euler = (math.radians(-5 * hit), math.radians(3 * sn(p, 3)), 0)
        R.pose(stand(shL=(-80, -10, 0), elL=(-110, 0, 0), shR=(-70, 15, 0), elR=(-120, 0, 0)))
    return R, [bag], anim


@bay_scene
def bay_gena(S, rig):
    """Gena checks tyre pressures: a set of tyres in warmers on a rack, one on the floor with the gauge on it."""
    rack = M('steel', 0x2a2c30, 0.45, 0.6)
    box(S, (-3.1, 0.9, 0.5), (1.9, 0.5, 0.04), rack)
    for k in range(4):
        tyre(S, (-3.75 + k * 0.44, 0.9, 0.85), r=0.32, w=0.24, axis='x', m=M('warmer', 0x8a1a22, 0.8))
    tyre(S, (-0.95, -0.45, 0.13), r=0.33, w=0.25)
    gauge = piece('gena_gauge', lambda Mh: (
        Mh.cyl((0, 0, 0), (0, 0, -0.12), 0.012, 0.012, M('steel', 0x8c9096, 0.45, 0.6), seg=6),
        Mh.cyl((0, -0.02, 0.02), (0, 0.02, 0.02), 0.035, 0.035, M('gauge', 0x1a1a1e, 0.4), seg=12)))
    R = Rig('gena', *rig, at=(-1.55, -0.45, 0), yaw=math.pi / 2, mocap=[('ual1', 'Crouch_Idle_Loop', 2)])
    R.attach(gauge, 'R', (0, 0.02, -0.02))
    return R, [], lambda p: R.pose(stand(root=((0, 0, -0.45), (0, 0, 0)), thR=(-100, 0, 0), knR=(120, 0, 0), thL=(-80, 0, 0), knL=(110, 0, 0)))


@bay_scene
def bay_amine(S, rig):
    """Amine chats with the crew from a stool by a high table, coffee cups out."""
    stool(S, -1.85, 0.05, h=0.62, color=0x2a2c30)
    table(S, -0.9, 0.2, w=0.6, d=0.6, h=1.0, color=0x1b1c20, round_=True)
    for dx in (-0.12, 0.14):
        S.cyl((-0.9 + dx, 0.2, 1.0), (-0.9 + dx, 0.2, 1.09), 0.04, 0.045, M('cup', 0xf2f2ee, 0.3), seg=12)
    stool(S, 0.05, 0.4, h=0.62, color=0x2a2c30)
    R = Rig('amine', *rig, at=(-1.85, 0.05, 0), yaw=0.6, mocap=[('ual1', 'Sitting_Talking_Loop', 2)])
    return R, [], lambda p: R.pose(stand(root=((0, 0, -0.3), (0, 0, 0)), thR=(-80, 0, 0), thL=(-80, 0, 0), knR=(80, 0, 0), knL=(80, 0, 0)))


@bay_scene
def bay_dread(S, rig):
    """Dread swings a sledgehammer onto a truck tyre."""
    big = M('tyre', 0x141416, 0.85)
    S.cyl((-0.85, -0.5, 0), (-0.85, -0.5, 0.4), 0.78, 0.78, big, seg=28)
    S.cyl((-0.85, -0.5, 0.398), (-0.85, -0.5, 0.405), 0.36, 0.36, M('opening', 0x0c0d0f, 0.9), seg=20)
    hammer = piece('dread_hammer', lambda Mh: (
        Mh.cyl((0, 0, 0.25), (0, 0, -0.55), 0.02, 0.02, M('handle', 0x5a3a1e, 0.6), seg=6),
        Mh.box((0, 0, -0.6), (0.1, 0.24, 0.1), M('steel', 0x3a3e46, 0.4, 0.8))))
    R = Rig('dread', *rig, at=(-1.9, -0.5, 0), yaw=math.pi / 2, mocap=[('ual2', 'TreeChopping_Loop', 5)])
    R.attach(hammer, 'R', (0, 0, 0))
    return R, [], lambda p: R.pose(stand(shR=(-120 + 90 * window(p % 0.2 * 5, 0.3, 0.6), 10, 0), shL=(-120, -10, 0)))


@bay_scene
def bay_vera(S, rig):
    """Vera unpacks a crate of new parts: lid off, parts boxes stacked beside it."""
    box(S, (-0.95, -0.4, 0.28), (0.9, 0.6, 0.56), M('crate', 0xb08a5a, 0.7))
    box(S, (-0.25, 0.25, 0.42), (0.08, 0.6, 0.84), M('crate', 0xb08a5a, 0.7), rot_z=0.3)
    for k, (x, y) in enumerate(((-3.0, 0.8), (-3.0, 0.8), (-2.4, 1.0))):
        box(S, (x, y, 0.18 + (k if k < 2 else 0) * 0.36), (0.5, 0.4, 0.34), M('carton', 0xb89a6a, 0.8))
    box(S, (-0.95, -0.4, 0.58), (0.4, 0.3, 0.08), M('part', 0x8c9096, 0.3, 0.8))
    R = Rig('vera', *rig, at=(-1.65, -0.4, 0), yaw=math.pi / 2,
            mocap=[('ual2', 'Chest_Open', 1), ('ual1', 'PickUp_Table', 1), ('ual1', 'Idle_Loop', 1)])
    return R, [], lambda p: R.pose(stand(torso=(30 * window(p, 0.1, 0.3) * (1 - window(p, 0.6, 0.8)), 0, 0)))


@bay_scene
def bay_ramzi(S, rig):
    """Ramzi briefs the mechanics at the strategy screen."""
    box(S, (-3.2, 1.0, 1.5), (2.2, 0.08, 1.3), M('screen_frame', 0x0a0a0c, 0.4))
    box(S, (-3.2, 0.95, 1.5), (2.06, 0.03, 1.18), M('screen', 0x0a1830, 0.3, 0, 0x163a6a, 1.6))
    line = M('screen_text', 0xffffff, 0.3, 0, 0xdfe8ff, 2.5)
    pts = [(-0.8, 0.3), (-0.3, 0.45), (0.4, 0.35), (0.8, 0.0), (0.5, -0.4), (-0.2, -0.3), (-0.7, -0.4), (-0.8, 0.3)]
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        a, b = Vector((-3.2 + ax, 0.92, 1.5 + az)), Vector((-3.2 + bx, 0.92, 1.5 + bz))
        S.cyl(a, b, 0.018, 0.018, line, seg=4)
    for x in (-3.8, -2.6):
        box(S, (x, 1.0, 0.45), (0.05, 0.05, 0.9), M('steel', 0x2a2c30, 0.45, 0.6))
    R = Rig('ramzi', *rig, at=(-1.7, -0.3, 0), yaw=-0.7, mocap=[('ual1', 'Idle_Talking_Loop', 2)])
    return R, [], lambda p: R.pose(stand(shR=(-40 + 15 * sn(p, 2), 20, 0), elR=(-60, 0, 0)))


@bay_scene
def bay_echo(S, rig):
    """Echo leans on the pit-lane railing, watching the track."""
    conc = M('barrier', 0xb8b8b4, 0.8)
    box(S, (-0.95, -0.6, 0.45), (0.35, 3.6, 0.9), conc)
    gm = M('steel', 0x8c9096, 0.45, 0.6)
    for k in range(5):
        S.cyl((-0.95, -2.2 + k * 0.8, 0.9), (-0.95, -2.2 + k * 0.8, 1.15), 0.025, 0.025, gm, seg=6)
    S.cyl((-0.95, -2.3, 1.15), (-0.95, 1.1, 1.15), 0.03, 0.03, gm, seg=8)
    R = Rig('echo', *rig, at=(-1.5, -0.6, 0), yaw=math.pi / 2, mocap=[('ual2', 'Idle_Rail_Loop', 1), ('ual2', 'Idle_Rail_Call', 1)])
    return R, [], lambda p: R.pose(stand(torso=(25, 0, 0), shR=(-70, 0, 0), elR=(-70, 0, 0), shL=(-70, 0, 0), elL=(-70, 0, 0)))


@bay_scene
def bay_kayo(S, rig):
    """Kayo picks tools off the workbench: pegboard of spanners behind."""
    box(S, (-0.75, -0.2, 0.45), (0.8, 1.8, 0.9), M('bench', 0x5a4a3a, 0.7))
    box(S, (-0.75, -0.2, 0.92), (0.84, 1.84, 0.05), M('steel', 0x8c9096, 0.45, 0.6))
    box(S, (-0.3, -0.2, 1.6), (0.05, 1.8, 1.2), M('pegboard', 0x2e3035, 0.7))
    gm = M('steel', 0x8c9096, 0.45, 0.6)
    for k in range(6):
        box(S, (-0.34, -0.9 + k * 0.28, 1.55 - (k % 2) * 0.1), (0.02, 0.04, 0.22 + k * 0.03), gm)
    for k in range(3):
        box(S, (-0.85, -0.6 + k * 0.4, 0.97), (0.04, 0.22, 0.02), gm, rot_z=0.3 * k)
    R = Rig('kayo', *rig, at=(-1.45, -0.2, 0), yaw=math.pi / 2,
            mocap=[('ual1', 'PickUp_Table', 1), ('ual1', 'Interact', 1), ('ual1', 'Idle_Loop', 1)])
    return R, [], lambda p: R.pose(stand(shR=(-50 * window(p, 0.1, 0.3), 10, 0)))


@bay_scene
def bay_cruz(S, rig):
    """Cruz warms up with jump drills: agility ladder, cones and a plyo box."""
    white = M('line', 0xe8e8e4, 0.6)
    for k in range(8):
        box(S, (-3.2 + k * 0.45, -1.3, 0.01), (0.04, 0.5, 0.015), white)
    for y in (-1.55, -1.05):
        box(S, (-1.6, y, 0.01), (3.2, 0.03, 0.015), white)
    for x in (-3.6, 0.0):
        cone(S, (x, -0.2, 0), 0.12, 0.3, M('cone_trainer', 0xe85a1a, 0.6))
    box(S, (-3.1, 0.6, 0.3), (0.6, 0.6, 0.6), M('crate', 0x6a5a48, 0.7))
    R = Rig('cruz', *rig, at=(-1.6, -0.3, 0), yaw=0.2,
            mocap=[('ual1', 'Jump_Start', 1), ('ual1', 'Jump_Land', 1), ('ual1', 'Jump_Start', 1), ('ual1', 'Jump_Land', 1)])
    return R, [], lambda p: R.pose(stand(root=((0, 0, 0.3 * max(0.0, sn(p, 2))), (0, 0, 0)), shR=(-150, 20, 0), shL=(-150, -20, 0)))


@bay_scene
def bay_taro(S, rig):
    """Taro's fencing practice on a piste, foil against a padded target."""
    box(S, (-1.6, -0.6, 0.006), (5.0, 1.3, 0.012), M('piste', 0x3a3e46, 0.6))
    white = M('line', 0xe8e8e4, 0.6)
    for x in (-3.9, -1.6, 0.7):
        box(S, (x, -0.6, 0.013), (0.05, 1.3, 0.01), white)
    box(S, (-0.15, -0.6, 0.75), (0.08, 0.08, 1.5), M('steel', 0x3a3e46, 0.4, 0.8))
    S.sphere((-0.2, -0.6, 1.35), 0.22, M('target', 0xf2f2ee, 0.7), seg=14, rings=8, scale=(0.5, 1, 1.3))
    foil = piece('taro_foil', lambda Mh: (
        Mh.cyl((0, 0, 0), (0, 0, -0.9), 0.005, 0.003, M('steel', 0xc8ccd2, 0.25, 0.9), seg=4),
        Mh.cyl((0, 0, 0.03), (0, 0, -0.02), 0.05, 0.05, M('guard', 0xc8ccd2, 0.25, 0.9), seg=12)))
    R = Rig('taro', *rig, at=(-1.9, -0.6, 0), yaw=math.pi / 2,
            mocap=[('ual1', 'Sword_Idle', 1), ('ual2', 'Sword_Regular_A', 1), ('ual2', 'Sword_Regular_A_Rec', 1),
                   ('ual2', 'Sword_Regular_B', 1), ('ual2', 'Sword_Regular_B_Rec', 1)])
    R.attach(foil, 'R', (0, 0.02, 0))
    return R, [], lambda p: R.pose(stand(shR=(-80, 10, 0), elR=(-20, 0, 0), thR=(-30, 0, 0), knL=(30, 0, 0)))


@bay_scene
def bay_skye(S, rig):
    """Skye sketches car designs on a drawing board; more sketches pinned to the wall."""
    board = M('easel', 0x6a5a48, 0.7)
    for dy in (-0.35, 0.35):
        S.cyl((-0.95, -0.5 + dy, 0), (-0.75, -0.5 + dy, 1.6), 0.025, 0.025, board, seg=6)
    box(S, (-0.85, -0.5, 1.2), (0.03, 1.0, 0.7), M('paper', 0xf6f6f2, 0.8))
    ink = M('ink', 0x1a1a1e, 0.6)
    # A sports-car side view in a few strokes.
    car = [(-0.4, -0.15), (-0.35, 0.0), (-0.15, 0.05), (0.0, 0.15), (0.2, 0.15), (0.32, 0.03), (0.42, 0.0), (0.42, -0.15), (-0.4, -0.15)]
    for (ay, az), (by, bz) in zip(car, car[1:]):
        S.cyl((-0.865, -0.5 + ay, 1.2 + az), (-0.865, -0.5 + by, 1.2 + bz), 0.008, 0.008, ink, seg=4)
    for wy in (-0.22, 0.25):
        S.cyl((-0.866, -0.5 + wy, 1.05), (-0.87, -0.5 + wy, 1.05), 0.07, 0.07, ink, seg=12)
    for k in range(3):
        box(S, (-3.8 + k * 0.7, 4.27, 1.8), (0.55, 0.02, 0.4), M('paper', 0xf6f6f2, 0.8))
    R = Rig('skye', *rig, at=(-1.45, -0.5, 0), yaw=math.pi / 2, mocap=[('ual1', 'Interact', 2)])
    return R, [], lambda p: R.pose(stand(shR=(-80 + 10 * sn(p, 4), 10, 0), elR=(-30, 0, 0)))


@bay_scene
def bay_vali(S, rig):
    """Vali gives an interview: press backdrop, camera on a tripod, a soft light."""
    box(S, (-2.0, 1.2, 1.25), (3.2, 0.06, 2.5), M('backdrop', 0x141416, 0.7))
    tile = M('logo', 0xd4a017, 0.4)
    for i in range(6):
        for j in range(4):
            box(S, (-3.3 + i * 0.52 + (j % 2) * 0.26, 1.16, 0.45 + j * 0.55), (0.2, 0.02, 0.08), tile)
    tri = M('steel', 0x1a1a1e, 0.45, 0.6)
    for a in range(3):
        ang = a * math.tau / 3
        S.cyl((-0.2, -1.6, 1.3), (-0.2 + 0.35 * math.cos(ang), -1.6 + 0.35 * math.sin(ang), 0), 0.015, 0.015, tri, seg=5)
    box(S, (-0.2, -1.6, 1.42), (0.22, 0.4, 0.22), M('camera', 0x1a1a1e, 0.4))
    S.cyl((-0.2, -1.4, 1.42), (-0.2, -1.32, 1.42), 0.07, 0.07, M('lens', 0x0a0a0c, 0.2), seg=12)
    S.cyl((-3.6, -1.0, 0), (-3.6, -1.0, 1.8), 0.02, 0.02, tri, seg=5)
    box(S, (-3.6, -1.0, 1.9), (0.6, 0.12, 0.45), M('softbox', 0xffffff, 0.5, 0, 0xfff4e6, 3.0), rot_z=-0.6)
    R = Rig('vali', *rig, at=(-1.8, 0.2, 0), yaw=-0.45, mocap=[('ual1', 'Idle_Talking_Loop', 2)])
    return R, [], lambda p: R.pose(stand(shR=(-35 + 15 * sn(p, 2), 20, 0), elR=(-70, 0, 0)))


@bay_scene
def bay_zane(S, rig):
    """Zane shoots hoops at a backboard on the side wall."""
    S.cyl((-0.8, 3.9, 0), (-0.8, 3.9, 3.0), 0.06, 0.06, M('hoop_pole', 0x3a3e46, 0.4, 0.8), seg=8)
    box(S, (-0.8, 3.5, 3.15), (1.2, 0.05, 0.8), M('backboard', 0xf2f2ee, 0.3))
    box(S, (-0.8, 3.47, 3.1), (0.45, 0.02, 0.35), M('board_line', 0xc81a1a, 0.4))
    rim = M('hoop_rim', 0xe85a1a, 0.4, 0.6)
    for k in range(16):
        a, b = math.tau * k / 16, math.tau * (k + 1) / 16
        S.cyl((-0.8 + 0.23 * math.cos(a), 3.2 + 0.23 * math.sin(a), 2.95), (-0.8 + 0.23 * math.cos(b), 3.2 + 0.23 * math.sin(b), 2.95),
              0.012, 0.012, rim, seg=4)
    ball = piece('zane_ball', lambda Mh: Mh.sphere((0, 0, 0), 0.12, M('ball', 0xd8641e, 0.6), seg=14, rings=9))
    R = Rig('zane', *rig, at=(-1.2, -1.2, 0), yaw=math.pi * 0.9, mocap=[('ual2', 'OverhandThrow', 1), ('ual1', 'Idle_Loop', 1)])
    hand, rim_c, floor = Vector((-1.25, -1.0, 2.0)), Vector((-0.8, 3.2, 3.05)), Vector((-0.9, 2.6, 0.12))

    def anim(p):
        # Release at ~0.2 of the loop, swish, bounce back towards him, caught before the next throw.
        if p < 0.17:
            pos = hand + Vector((0, 0, -0.6 + 0.6 * window(p, 0.0, 0.17)))
        elif p < 0.45:
            t = window(p, 0.17, 0.45)
            pos = hand.lerp(rim_c, t) + Vector((0, 0, 1.4 * math.sin(math.pi * t)))
        elif p < 0.55:
            pos = rim_c.lerp(floor, window(p, 0.45, 0.55))
        else:
            t = window(p, 0.55, 1.0)
            pos = floor.lerp(hand + Vector((0, 0, -0.6)), t) + Vector((0, 0, 0.8 * math.sin(math.pi * t)))
        ball.location = pos
        R.pose(stand(shR=(-160 * window(p, 0.05, 0.17), 10, 0), shL=(-150 * window(p, 0.05, 0.17), -10, 0)))
    return R, [ball], anim


@bay_scene
def bay_blitz(S, rig):
    """Blitz on a coffee break at the espresso counter."""
    box(S, (-1.6, 1.0, 0.5), (2.0, 0.6, 1.0), M('counter', 0x3a3e46, 0.6))
    box(S, (-1.6, 1.0, 1.02), (2.04, 0.64, 0.04), M('steel', 0x8c9096, 0.3, 0.7))
    box(S, (-2.1, 1.05, 1.27), (0.45, 0.4, 0.46), M('machine', 0xc8ccd2, 0.25, 0.9))
    box(S, (-2.1, 0.86, 1.15), (0.3, 0.04, 0.05), M('steel', 0x1a1a1e, 0.4, 0.6))
    for dx in (-0.9, -0.75):
        S.cyl((-1.6 + dx + 1.4, 0.95, 1.04), (-1.6 + dx + 1.4, 0.95, 1.12), 0.035, 0.04, M('cup', 0xf2f2ee, 0.3), seg=12)
    stool(S, -0.2, 0.2, h=0.7, color=0x2a2c30)
    cup = piece('blitz_cup', lambda Mh: Mh.cyl((0, 0, -0.04), (0, 0, 0.05), 0.035, 0.042, M('cup', 0xf2f2ee, 0.3), seg=12))
    R = Rig('blitz', *rig, at=(-1.4, -0.3, 0), yaw=0.15, mocap=[('ual2', 'Consume', 1), ('ual1', 'Idle_Loop', 1)])
    R.attach(cup, 'R', (0, 0, 0.02))
    return R, [], lambda p: R.pose(stand(shR=(-60 * window(p, 0.1, 0.25) * (1 - window(p, 0.4, 0.55)), 10, 0), elR=(-120, 0, 0)))


@bay_scene
def bay_luna(S, rig):
    """Luna photographs the cars: camera up, bag and spare lens on the floor."""
    box(S, (-0.4, -0.2, 0.15), (0.45, 0.3, 0.3), M('bag', 0x2a2c30, 0.8))
    S.cyl((-0.1, -0.35, 0), (-0.1, -0.35, 0.16), 0.05, 0.05, M('lens', 0x1a1a1e, 0.4), seg=12)
    cam = piece('luna_camera', lambda Mh: (
        Mh.box((0, 0, 0), (0.14, 0.09, 0.1), M('camera', 0x1a1a1e, 0.4)),
        Mh.cyl((0, -0.045, 0), (0, -0.13, 0), 0.035, 0.035, M('lens', 0x0a0a0c, 0.2), seg=12)))
    R = Rig('luna', *rig, at=(0.5, -1.5, 0), yaw=math.pi / 2 + 0.25, mocap=[('ual1', 'Idle_Torch_Loop', 4)])
    R.attach(cam, 'L', (0, -0.04, 0.03))
    return R, [], lambda p: R.pose(stand(shR=(-90, 10, 0), elR=(-60, 0, 0), shL=(-80, -10, 0), elL=(-70, 0, 0)))


@bay_scene
def bay_nyx(S, rig):
    """Nyx holds a work lamp over an engine on its stand."""
    gm = M('steel', 0x2a2c30, 0.45, 0.6)
    box(S, (-0.9, -0.4, 0.35), (0.12, 0.5, 0.7), gm)
    box(S, (-0.9, -0.4, 0.04), (0.7, 0.7, 0.08), gm)
    eng = M('engine', 0x5a5e64, 0.4, 0.7)
    box(S, (-0.9, -0.4, 0.95), (0.55, 0.6, 0.45), eng)
    for dx in (-0.2, 0.2):
        box(S, (-0.9 + dx, -0.4, 1.22), (0.18, 0.62, 0.12), M('cover', 0x8a1a22, 0.35, 0.4))
    S.cyl((-0.9, -0.75, 0.95), (-0.9, -0.85, 0.95), 0.12, 0.12, M('steel', 0x8c9096, 0.45, 0.6), seg=16)
    lamp = piece('nyx_lamp', lambda Mh: (
        Mh.cyl((0, 0, 0.12), (0, 0, -0.12), 0.02, 0.02, M('handle', 0x1a1a1e, 0.6), seg=6),
        Mh.cyl((0, 0, -0.12), (0, 0, -0.32), 0.04, 0.04, M('lamp_glow', 0xffffff, 0.3, 0, 0xfff2d8, 9.0), seg=10)))
    R = Rig('nyx', *rig, at=(-1.55, -0.4, 0), yaw=math.pi / 2, mocap=[('ual2', 'Idle_Lantern_Loop', 2)])
    R.attach(lamp, 'R', (0, 0, 0))
    return R, [], lambda p: R.pose(stand(shR=(-60, 10, 0), elR=(-60, 0, 0)))


@bay_scene
def bay_sol(S, rig):
    """Sol on the phone with a sponsor, folders and a laptop on the hospitality table."""
    table(S, -2.6, 0.9, w=1.4, d=0.7, h=0.75, color=0xf2f2ee)
    box(S, (-2.8, 0.9, 0.77), (0.4, 0.28, 0.02), M('laptop', 0x1a1a1e, 0.4, 0.3))
    box(S, (-2.8, 1.03, 0.9), (0.4, 0.02, 0.26), M('screen', 0x0a1830, 0.3, 0, 0x2a5aa8, 2.0))
    for k in range(3):
        box(S, (-2.2, 0.85, 0.77 + k * 0.02), (0.3, 0.22, 0.015), M('folder', 0x1f3a8a, 0.6))
    phone = piece('sol_phone', lambda Mh: Mh.box((0, 0, 0), (0.07, 0.01, 0.15), M('phone', 0x101012, 0.3)))
    R = Rig('sol', *rig, at=(-1.4, -0.6, 0), yaw=0.35, mocap=[('ual2', 'Idle_TalkingPhone_Loop', 2)])
    R.attach(phone, 'R', (0, 0.02, 0.03))
    return R, [], lambda p: R.pose(stand(shR=(-150, 40, 0), elR=(-140, 0, 0)))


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
    sc.frame_set(int(sc.frame_end * 0.3))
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
    paint, accent, glow = COLOURS[did]
    # Blocky fallback rig look: (female, skin, hair style, hair colour) — the MakeHuman people come from people.py.
    look = (did in ('eva', 'mila', 'gena', 'vera', 'echo', 'skye', 'luna', 'nyx'), 0xc89068, 'short', 0x1a1210)
    S = Mesh(f'set_{did}')
    bay(S, glow)
    R, props, anim = B[did](S, (look, paint, accent))
    S.build(smooth_angle=40)
    if surfaces.available():
        surfaces.texturize(list(bpy.context.scene.objects))
    # Loop length: the clips at their natural speed.
    secs = sum(CLIP_S[c] * n for _, c, n in R.clips) if R.clips else 4.0
    paddock_kit.LOOP = max(72, round(secs * FPS))
    bake(anim, list(R.parts.values()) + props)
    if hasattr(R, 'bake_bones'):
        R.bake_bones((0, paddock_kit.LOOP, STEP))
    export_glb(did)
    if PREVIEW:
        preview(did, R.base)


for did in (ONLY or list(B)):
    build(did)
print('done')
