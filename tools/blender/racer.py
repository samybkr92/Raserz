"""Racer characters modelled in Blender: public/models/chars/racer-<id>.glb (and racer-<id>-helmet.glb).

Stylised proportions (slightly big head), race suit with stripes, gloves and boots; standing with the helmet
under the arm (garage) or helmet on (ejected when busted). Materials named suit / stripe / helmet take each
driver's colours in game. Twelve looks map to the roster's model ids (male-a..f, female-a..f).

Usage: blender -b --python tools/blender/racer.py -- OUT_DIR [PREVIEW_DIR]
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Mesh, export, material, reset  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/chars'
PREVIEW = argv[1] if len(argv) > 1 else None

# id: (female, skin, hair style, hair colour)
LOOKS = {
    'male-a': (False, 0xe0ac86, 'short', 0x3a2416), 'male-b': (False, 0x8a5a3a, 'buzz', 0x1a1210),
    'male-c': (False, 0xf0c8a8, 'quiff', 0xc8902a), 'male-d': (False, 0x5a3a28, 'curly', 0x141010),
    'male-e': (False, 0xc89068, 'spiky', 0x2a2a2a), 'male-f': (False, 0xd8a078, 'slick', 0x5a3018),
    'female-a': (True, 0xf0c8a8, 'ponytail', 0x6a3a1a), 'female-b': (True, 0x8a5a3a, 'curly', 0x1a1210),
    'female-c': (True, 0xe0ac86, 'bob', 0x1a1a1a), 'female-d': (True, 0xc89068, 'bun', 0x3a2416),
    'female-e': (True, 0x5a3a28, 'braids', 0x141010), 'female-f': (True, 0xf2d0b0, 'long', 0xe0b050),
}


def racer(cid, helmet_on):
    female, skin_c, hair_style, hair_c = LOOKS[cid]
    reset()
    suit = material('suit', 0x2a62e8, 0.6)
    stripe = material('stripe', 0xff8a1f, 0.5)
    helmet = material('helmet', 0xff8a1f, 0.18)
    visor = material('visor', 0x101820, 0.05, 0.6)
    skin = material('skin', skin_c, 0.65)
    hair = material('hair', hair_c, 0.7)
    dark = material('boots', 0x1c1e22, 0.6)
    white = material('patch', 0xf6f6f2, 0.5)
    eye = material('eye', 0x141414, 0.3)
    M = Mesh(f'racer-{cid}')
    hip_w = 0.115 if female else 0.11
    sh_w = 0.2 if female else 0.23
    # Legs and boots.
    for sx in (-1, 1):
        x = sx * hip_w
        M.cyl((x, 0, 0.12), (x, 0, 0.5), 0.07, 0.085, suit, seg=10)
        M.cyl((x, 0, 0.5), (x, 0, 0.9), 0.085, 0.1, suit, seg=10)
        M.cyl((x + sx * 0.088, 0, 0.14), (x + sx * 0.099, 0, 0.88), 0.012, 0.012, stripe, seg=4)
        M.sphere((x, -0.05, 0.07), 0.09, dark, seg=10, rings=6, scale=(0.9, 1.5, 0.75))
    # Hips, torso (slight hourglass for female), collar.
    M.sphere((0, 0, 0.92), 0.17, suit, seg=12, rings=8, scale=(1.05, 0.8, 0.6))
    rows = []
    for k in range(7):
        t = k / 6
        z = 0.92 + 0.52 * t
        w = (0.16 + 0.07 * t) if not female else (0.165 - 0.04 * math.sin(math.pi * t * 0.9) + 0.06 * t)
        rows.append([Vector((math.cos(a) * w, math.sin(a) * w * 0.72, z)) for a in [math.tau * i / 14 for i in range(14)]])
    M.grid(rows, suit, cap_end=True)
    M.cyl((0, 0, 1.43), (0, 0, 1.48), 0.11, 0.09, stripe, seg=12)
    # Side stripes and chest patch.
    for sx in (-1, 1):
        M.box((sx * 0.205, 0, 1.2), (0.02, 0.06, 0.45), stripe)
    M.box((0.08, -0.155, 1.3), (0.09, 0.012, 0.06), white)
    # Arms: right hand on the hip, left arm holds the helmet (or hangs when it is worn).
    shoulder = {sx: Vector((sx * sh_w, 0, 1.4)) for sx in (-1, 1)}
    M.sphere(shoulder[1], 0.075, suit, seg=8, rings=6)
    M.sphere(shoulder[-1], 0.075, suit, seg=8, rings=6)
    el_r, hand_r = Vector((0.34, 0.02, 1.12)), Vector((0.2, 0.0, 0.98))
    M.cyl(shoulder[1], el_r, 0.06, 0.052, suit, seg=8)
    M.cyl(el_r, hand_r, 0.052, 0.045, suit, seg=8)
    M.sphere(hand_r, 0.055, dark, seg=8, rings=5)
    if helmet_on:
        el_l, hand_l = Vector((-0.3, 0.0, 1.12)), Vector((-0.3, -0.02, 0.86))
    else:
        el_l, hand_l = Vector((-0.31, -0.06, 1.12)), Vector((-0.24, -0.16, 1.02))
    M.cyl(shoulder[-1], el_l, 0.06, 0.052, suit, seg=8)
    M.cyl(el_l, hand_l, 0.052, 0.045, suit, seg=8)
    M.sphere(hand_l, 0.055, dark, seg=8, rings=5)
    # Neck and head.
    M.cyl((0, 0, 1.46), (0, 0, 1.54), 0.055, 0.055, skin, seg=8)
    head = Vector((0, -0.01, 1.68))
    if helmet_on:
        M.sphere(head, 0.19, helmet, seg=18, rings=12, scale=(0.95, 1.05, 1.0))
        M.sphere(head + Vector((0, -0.09, 0.0)), 0.165, visor, seg=16, rings=10, scale=(0.9, 0.75, 0.55))
        M.box(head + Vector((0, 0.08, 0.18)), (0.08, 0.2, 0.04), stripe)
    else:
        M.sphere(head, 0.15, skin, seg=16, rings=12, scale=(0.92, 0.98, 1.08))
        for sx in (-1, 1):
            M.sphere(head + Vector((sx * 0.055, -0.128, 0.02)), 0.022, eye, seg=8, rings=5, scale=(0.8, 0.5, 1.2))
            M.box(head + Vector((sx * 0.055, -0.135, 0.07)), (0.05, 0.01, 0.012), hair)
            M.sphere(head + Vector((sx * 0.14, 0, 0.0)), 0.03, skin, seg=6, rings=4, scale=(0.5, 1, 1.4))
        M.sphere(head + Vector((0, -0.145, -0.02)), 0.022, skin, seg=6, rings=4, scale=(0.8, 1, 1))
        M.box(head + Vector((0, -0.135, -0.07)), (0.05, 0.01, 0.012), material('mouth', 0x8a3a3a, 0.5))
        hair_mesh(M, hair, head, hair_style)
        # Helmet held at the left hip.
        hc = Vector((-0.3, -0.2, 1.0))
        M.sphere(hc, 0.17, helmet, seg=16, rings=10, scale=(0.95, 1.05, 1.0))
        M.sphere(hc + Vector((0.0, -0.08, 0.0)), 0.15, visor, seg=14, rings=8, scale=(0.9, 0.75, 0.55))
        M.box(hc + Vector((0, 0.07, 0.16)), (0.07, 0.18, 0.035), stripe)
    M.build(smooth_angle=55)
    show = PREVIEW if cid in ('male-a', 'female-a', 'male-d', 'female-e') and not helmet_on else None
    export(f'racer-{cid}{"-helmet" if helmet_on else ""}', OUT, show)


def hair_mesh(M, hair, head, style):
    top = head + Vector((0, 0.01, 0.03))
    if style in ('short', 'quiff', 'slick', 'spiky', 'buzz', 'bob', 'long', 'ponytail', 'bun', 'braids'):
        thick = 0.163 if style != 'buzz' else 0.153
        M.sphere(top, thick, hair, seg=16, rings=10, scale=(0.95, 1.0, 1.0), half=True)
        M.sphere(top + Vector((0, 0.03, -0.04)), thick * 0.98, hair, seg=14, rings=8, scale=(0.95, 0.9, 0.8))
    if style == 'quiff':
        M.sphere(top + Vector((0, -0.08, 0.13)), 0.08, hair, seg=10, rings=6, scale=(1.4, 1.0, 0.7))
    if style == 'spiky':
        for k in range(7):
            a = math.tau * k / 7
            M.cyl(top + Vector((math.cos(a) * 0.08, math.sin(a) * 0.08, 0.1)), top + Vector((math.cos(a) * 0.14, math.sin(a) * 0.14, 0.22)), 0.04, 0.005, hair, seg=5)
    if style == 'slick':
        M.sphere(top + Vector((0, 0.06, 0.06)), 0.15, hair, seg=12, rings=8, scale=(0.95, 1.0, 0.75))
    if style == 'curly':
        for k in range(14):
            a = math.tau * k / 14
            for zz in (0.05, 0.13):
                M.sphere(top + Vector((math.cos(a) * 0.13, math.sin(a) * 0.13 + 0.02, zz)), 0.06, hair, seg=7, rings=5)
        M.sphere(top + Vector((0, 0.01, 0.15)), 0.12, hair, seg=10, rings=6)
    if style == 'bob':
        M.cyl(top + Vector((0, 0.02, 0.02)), top + Vector((0, 0.03, -0.17)), 0.168, 0.175, hair, seg=16)
    if style == 'long':
        M.cyl(top + Vector((0, 0.04, 0.0)), top + Vector((0, 0.07, -0.42)), 0.16, 0.13, hair, seg=14)
    if style == 'ponytail':
        M.sphere(top + Vector((0, 0.16, 0.0)), 0.05, hair, seg=8, rings=6)
        M.cyl(top + Vector((0, 0.18, -0.02)), top + Vector((0, 0.24, -0.32)), 0.05, 0.02, hair, seg=8)
    if style == 'bun':
        M.sphere(top + Vector((0, 0.1, 0.14)), 0.08, hair, seg=10, rings=6)
    if style == 'braids':
        for sx in (-1, 1):
            for k in range(6):
                M.sphere(top + Vector((sx * 0.13, 0.08, -0.05 - k * 0.06)), 0.035, hair, seg=6, rings=4)


for cid in LOOKS:
    racer(cid, False)
    racer(cid, True)
