"""Garage workshop for the menu hub: public/models/garage/garage.glb.

Props only (the room shell, its painted concrete and block walls, and the sky outside the roller door are built in
three.js with canvas textures so they can tile). Coordinates below are written in game space (x right, y up,
z toward the camera) and converted to Blender's Z-up: game (x, y, z) -> Blender (x, -z, y).
The car sits at the origin; the back wall is at z = -7, the left wall at x = -8, the roller door opening spans
x -6.6..-2.2 on the back wall.

Usage: blender -b --python tools/blender/garage.py -- OUT_DIR [PREVIEW_DIR]
"""
import math
import os
import sys

from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Mesh, export, material, reset  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/garage'
PREVIEW = argv[1] if len(argv) > 1 else None


def G(x, y, z):
    """Game space -> Blender space."""
    return Vector((x, -z, y))


def gbox(M, c, size, m, rot_y=0.0):
    """Box centred at game-space c with game-space size (sx, sy, sz), rotated about the game up axis."""
    sx, sy, sz = size
    M.box(G(*c), (sx, sz, sy), m, rot=Matrix.Rotation(rot_y, 3, 'Z') if rot_y else None)


def gcyl(M, a, b, r0, r1, m, seg=16, caps=True):
    M.cyl(G(*a), G(*b), r0, r1, m, seg=seg, caps=caps)


def lathe(M, c, prof, m, seg=24, axis='y'):
    """Surface of revolution around a vertical (game y) or horizontal (game x) axis; prof = [(radius, offset)]."""
    rows = []
    for r, h in prof:
        ring = []
        for i in range(seg):
            a = math.tau * i / seg
            if axis == 'y':
                ring.append(G(c[0] + math.cos(a) * r, c[1] + h, c[2] + math.sin(a) * r))
            else:
                ring.append(G(c[0] + h, c[1] + math.cos(a) * r, c[2] + math.sin(a) * r))
        rows.append(ring)
    M.grid(rows, m)


reset()
steel = material('steel', 0x6c7480, 0.45, 0.85)
dark_steel = material('steel_dark', 0x2c3036, 0.5, 0.8)
chrome = material('chrome', 0xdfe4ea, 0.12, 1.0)
rubber = material('rubber', 0x18191b, 0.88)
red = material('paint_red', 0xc8202a, 0.32, 0.15)
orange = material('paint_orange', 0xf07a12, 0.4, 0.1)
yellow = material('paint_yellow', 0xffc21a, 0.42)
blue = material('paint_blue', 0x1f4fa8, 0.4, 0.1)
black = material('paint_black', 0x15171a, 0.5)
white = material('paint_white', 0xeceae4, 0.5)
wood = material('wood', 0x9a6a3a, 0.7)
board = material('pegboard', 0xc4a274, 0.8)
card = material('cardboard', 0xb48a56, 0.85)
glass = material('glass_lit', 0xffe6c0, 0.2, 0.0, emit=0xffd8a8, strength=2.2)
tube = material('tube', 0xffffff, 0.3, 0.0, emit=0xf2f6ff, strength=9.0)
lamp_warm = material('lamp_warm', 0xffffff, 0.3, 0.0, emit=0xffc27a, strength=6.0)
cone_o = material('cone', 0xff5a12, 0.55)
asphalt = material('asphalt', 0x3a3a3e, 0.92)
facade = material('facade', 0xe8d8c0, 0.85)
facade_lit = material('facade_window', 0x2a2420, 0.3, 0.0, emit=0xffb060, strength=3.0)
palm = material('palm', 0x2c4a22, 0.8)
trunk = material('trunk', 0x6a4a2a, 0.9)

M = Mesh('garage')

# ---- Steel roof structure: I-beams across the room and two long purlins.
for z in (-6.0, -2.5, 1.0, 4.5):
    gbox(M, (0, 5.55, z), (16.2, 0.06, 0.32), dark_steel)
    gbox(M, (0, 5.32, z), (16.2, 0.4, 0.05), dark_steel)
    gbox(M, (0, 5.1, z), (16.2, 0.06, 0.32), dark_steel)
for x in (-4.5, 4.5):
    gbox(M, (x, 5.75, 0.5), (0.18, 0.18, 15.5), dark_steel)
# Columns along the side walls.
for z in (-6.0, -2.5, 1.0, 4.5):
    for x in (-7.75, 7.75):
        gbox(M, (x, 2.7, z), (0.32, 5.4, 0.32), blue)

# ---- Fluorescent fixtures on chains.
for z in (-4.3, -0.8, 2.8):
    for x in (-3.6, 0.0, 3.6):
        gbox(M, (x, 4.38, z), (2.5, 0.09, 0.34), white)
        gbox(M, (x, 4.31, z - 0.07), (2.36, 0.05, 0.07), tube)
        gbox(M, (x, 4.31, z + 0.07), (2.36, 0.05, 0.07), tube)
        for dx in (-1.0, 1.0):
            gcyl(M, (x + dx, 4.42, z), (x + dx, 5.1, z), 0.012, 0.012, steel, seg=4)

# ---- Roller door (back wall, x -6.6..-2.2): half open, slats from 2.1 m to 3.9 m, drum housing on top.
door_x0, door_x1, wall_z = -6.6, -2.2, -7.0
rows = []
for k in range(0, 37):
    y = 2.1 + k * 0.05
    z = wall_z + 0.06 + 0.025 * math.sin(k * math.pi / 2)
    rows.append([G(door_x0, y, z), G(door_x1, y, z)])
for k in range(len(rows) - 1):
    M.face([rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]], material('door', 0x9aa3ad, 0.5, 0.6))
gbox(M, ((door_x0 + door_x1) / 2, 2.08, wall_z + 0.1), (door_x1 - door_x0, 0.12, 0.08), dark_steel)
gcyl(M, (door_x0 - 0.1, 4.15, wall_z + 0.35), (door_x1 + 0.1, 4.15, wall_z + 0.35), 0.3, 0.3, steel, seg=20)
for x in (door_x0 - 0.06, door_x1 + 0.06):
    gbox(M, (x, 2.0, wall_z + 0.08), (0.12, 4.0, 0.16), yellow)
# Hazard stripes painted on the door guides are done in the floor texture; a stop sign plate sits beside the door.
gbox(M, (door_x1 + 0.6, 1.5, wall_z + 0.03), (0.35, 0.5, 0.02), yellow)

# ---- Street outside the door: asphalt, kerb, facades across the road with lit windows, a palm.
gbox(M, (-4.4, -0.02, -11.5), (20, 0.04, 9), asphalt)
gbox(M, (-4.4, 0.08, -14.0), (20, 0.16, 0.4), white)
for i, (x, w, h) in enumerate([(-12.5, 4.2, 9.0), (-8.0, 4.8, 12.0), (-3.2, 4.6, 8.5), (1.6, 5.0, 11.0)]):
    zf = -16.5
    gbox(M, (x, h / 2, zf - 2), (w, h, 4), facade)
    for fy in range(1, int(h // 2.6)):
        for fx in range(int(w // 1.4)):
            wx = x - w / 2 + 0.8 + fx * 1.4
            lit = facade_lit if (i * 7 + fy * 3 + fx) % 4 else glass
            gbox(M, (wx, fy * 2.6 + 0.4, zf + 0.02), (0.7, 1.2, 0.04), lit)
    gbox(M, (x, h + 0.15, zf - 2), (w + 0.2, 0.3, 4.2), white)
gcyl(M, (-5.0, 0, -13.2), (-4.7, 6.5, -13.4), 0.18, 0.12, trunk, seg=8)
for k in range(9):
    a = math.tau * k / 9
    tip = Vector((-4.7 + math.cos(a) * 2.4, 5.6, -13.4 + math.sin(a) * 2.4))
    base = Vector((-4.7, 6.5, -13.4))
    side = Vector((-math.sin(a), 0, math.cos(a))) * 0.32
    mid = (base + tip) / 2 + Vector((0, 0.5, 0))
    M.face([G(*base), G(*(mid + side)), G(*tip), G(*(mid - side))], palm)
    M.face([G(*base), G(*(mid - side)), G(*tip), G(*(mid + side))], palm)
# Street lamp across the road.
gcyl(M, (-0.6, 0, -14.6), (-0.6, 5.2, -14.6), 0.08, 0.06, black, seg=8)
gbox(M, (-0.6, 5.2, -14.2), (0.3, 0.2, 0.9), black)
gbox(M, (-0.6, 5.08, -13.9), (0.22, 0.04, 0.3), lamp_warm)

# ---- Workbench + pegboard tool wall (back wall, x -1.6..2.6).
bx0, bx1, bz = -1.6, 2.6, -6.55
gbox(M, ((bx0 + bx1) / 2, 0.95, bz), (bx1 - bx0, 0.07, 0.8), wood)
for x in (bx0 + 0.08, bx1 - 0.08):
    for z in (bz - 0.33, bz + 0.33):
        gbox(M, (x, 0.46, z), (0.06, 0.92, 0.06), steel)
gbox(M, ((bx0 + bx1) / 2, 0.22, bz), (bx1 - bx0 - 0.1, 0.04, 0.72), steel)
gbox(M, (bx0 + 0.9, 0.55, bz + 0.05), (1.4, 0.55, 0.62), red)  # drawer unit under the bench
for k in range(3):
    gbox(M, (bx0 + 0.9, 0.38 + k * 0.17, bz + 0.37), (1.3, 0.13, 0.02), material('drawer_red', 0xd8323a, 0.3, 0.15))
    gbox(M, (bx0 + 0.9, 0.4 + k * 0.17, bz + 0.39), (0.5, 0.02, 0.02), chrome)
gbox(M, (bx1 - 0.4, 1.1, bz + 0.15), (0.24, 0.22, 0.18), dark_steel)  # bench vice
gbox(M, (bx1 - 0.4, 1.18, bz + 0.32), (0.3, 0.06, 0.12), dark_steel)
gcyl(M, (bx1 - 0.4, 1.18, bz + 0.4), (bx1 - 0.4, 1.18, bz + 0.62), 0.015, 0.015, chrome, seg=6)
for i, (x, c) in enumerate([(0.2, red), (0.36, blue), (0.5, yellow)]):
    gcyl(M, (x, 0.985, bz - 0.15), (x, 1.2 + 0.03 * i, bz - 0.15), 0.06, 0.06, c, seg=12)
gbox(M, (1.2, 1.03, bz + 0.05), (0.45, 0.1, 0.3), orange)  # parts tray
gbox(M, ((bx0 + bx1) / 2, 1.9, wall_z + 0.03), (bx1 - bx0, 1.6, 0.03), board)
# Tools on the pegboard: spanners in a row, hammers, screwdrivers, a coiled air hose.
for i in range(9):
    x = bx0 + 0.35 + i * 0.13
    L = 0.22 + i * 0.025
    gbox(M, (x, 2.25, wall_z + 0.06), (0.025, L, 0.012), chrome)
    gcyl(M, (x, 2.25 + L / 2, wall_z + 0.06), (x, 2.25 + L / 2, wall_z + 0.075), 0.03, 0.03, chrome, seg=8)
for i in range(3):
    x = bx0 + 1.75 + i * 0.25
    gbox(M, (x, 1.95, wall_z + 0.07), (0.035, 0.32, 0.02), wood)
    gbox(M, (x, 2.13, wall_z + 0.07), (0.14, 0.05, 0.05), dark_steel)
for i, c in enumerate([red, yellow, blue, red, black, yellow]):
    x = bx0 + 2.65 + i * 0.12
    gcyl(M, (x, 1.55, wall_z + 0.07), (x, 1.72, wall_z + 0.07), 0.022, 0.022, c, seg=8)
    gcyl(M, (x, 1.72, wall_z + 0.07), (x, 1.9, wall_z + 0.07), 0.006, 0.006, chrome, seg=4)
for k in range(5):
    lathe(M, (bx1 - 0.55, 1.75, wall_z + 0.12), [(0.22 + k * 0.004, -0.02 + k * 0.012), (0.24 + k * 0.004, -0.01 + k * 0.012)], material('hose', 0xf0b018, 0.5), seg=20, axis='x')

# ---- Rolling tool chest (red, tall) beside the bench.
cx, cz = 3.6, -6.45
gbox(M, (cx, 0.62, cz), (1.15, 1.0, 0.62), red)
gbox(M, (cx, 1.42, cz - 0.04), (1.12, 0.6, 0.52), red)
gbox(M, (cx, 1.74, cz - 0.04), (1.14, 0.05, 0.54), black)
for k in range(5):
    y = 0.28 + k * 0.19
    gbox(M, (cx, y, cz + 0.315), (1.06, 0.15, 0.02), material('drawer_red', 0xd8323a, 0.3, 0.15))
    gbox(M, (cx, y + 0.05, cz + 0.335), (0.9, 0.025, 0.025), chrome)
for k in range(3):
    y = 1.2 + k * 0.15
    gbox(M, (cx, y, cz + 0.225), (1.04, 0.12, 0.02), material('drawer_red', 0xd8323a, 0.3, 0.15))
    gbox(M, (cx, y + 0.04, cz + 0.245), (0.8, 0.02, 0.02), chrome)
for x in (cx - 0.48, cx + 0.48):
    for z in (cz - 0.22, cz + 0.22):
        gcyl(M, (x - 0.05, 0.06, z), (x + 0.05, 0.06, z), 0.06, 0.06, rubber, seg=10)

# ---- Pallet racking with stock (back-right corner).
rx0, rx1, rz = 5.0, 7.7, -6.4
for x in (rx0, rx1):
    for z in (rz - 0.45, rz + 0.45):
        gbox(M, (x, 1.6, z), (0.08, 3.2, 0.08), blue)
for y in (0.15, 1.15, 2.15, 3.1):
    for z in (rz - 0.45, rz + 0.45):
        gbox(M, ((rx0 + rx1) / 2, y, z), (rx1 - rx0, 0.1, 0.06), orange)
    gbox(M, ((rx0 + rx1) / 2, y + 0.06, rz), (rx1 - rx0 - 0.1, 0.03, 0.9), wood)
for i in range(6):
    x = rx0 + 0.35 + (i % 3) * 0.8
    y = 1.21 + (i // 3) * 1.0
    gbox(M, (x, y + 0.2, rz), (0.6, 0.4, 0.5 + 0.1 * (i % 2)), card)
for i, c in enumerate([red, red, yellow, blue, blue, red, yellow]):
    x = rx0 + 0.25 + i * 0.34
    gcyl(M, (x, 0.21, rz + 0.1), (x, 0.62, rz + 0.1), 0.13, 0.13, c, seg=14)
    gcyl(M, (x + 0.05, 0.62, rz + 0.1), (x + 0.05, 0.68, rz + 0.1), 0.025, 0.025, black, seg=6)
for i, c in enumerate([white, yellow, red]):
    M.sphere(G(rx0 + 0.5 + i * 0.7, 2.37 + 0.16, rz + 0.1), 0.17, c, seg=14, rings=10, scale=(0.95, 1.05, 1.0))

# ---- Tyre stacks along the left wall and by the door.
def tyre(x, y, z, r=0.34, w=0.25, ri=0.21):
    prof = [(ri, 0.02), (ri + 0.02, 0.0), (r - 0.03, 0.0), (r, 0.03), (r + 0.005, w / 2), (r, w - 0.03), (r - 0.03, w), (ri + 0.02, w), (ri, w - 0.02), (ri, 0.02)]
    lathe(M, (x, y, z), prof, rubber, seg=28)


for (x, z, n) in [(-7.25, -5.6, 5), (-7.25, -4.85, 4), (-6.55, -5.25, 3), (-7.25, -2.0, 6), (-7.25, -1.25, 5), (-7.2, 2.2, 3), (-1.6, -5.3, 2)]:
    for k in range(n):
        tyre(x + (0.02 if k % 2 else -0.02), k * 0.25, z)

# ---- Oil drums, compressor, floor jack, cones, fire extinguisher.
def drum(x, z, c, tilt=0.0):
    gcyl(M, (x, 0.0, z), (x, 0.88, z), 0.29, 0.29, c, seg=24)
    for y in (0.29, 0.59):
        lathe(M, (x, y, z), [(0.29, -0.02), (0.305, 0.0), (0.29, 0.02)], c, seg=24)
    gcyl(M, (x + 0.12, 0.88, z), (x + 0.12, 0.9, z), 0.04, 0.04, chrome, seg=8)


drum(-7.1, 0.0, blue)
drum(-6.5, 0.35, red)
drum(-7.1, 0.75, blue)
gcyl(M, (-6.9, 0.45, 4.2), (-5.6, 0.45, 4.2), 0.3, 0.3, red, seg=20)  # compressor tank
gbox(M, (-6.25, 0.92, 4.2), (0.55, 0.32, 0.4), black)
gcyl(M, (-6.25, 0.92, 4.42), (-6.25, 0.92, 4.5), 0.1, 0.1, chrome, seg=12)
for x in (-6.75, -5.75):
    gbox(M, (x, 0.08, 4.2), (0.08, 0.16, 0.5), black)
# Floor jack in front-left of the car.
gbox(M, (-2.6, 0.1, 1.6), (0.36, 0.14, 0.9), red, rot_y=0.5)
gcyl(M, (-2.5, 0.18, 1.35), (-2.1, 0.95, 2.4), 0.02, 0.02, chrome, seg=6)
for (x, z) in [(-2.75, 1.25), (-2.45, 1.25), (-2.75, 1.95), (-2.45, 1.95)]:
    gcyl(M, (x, 0.05, z), (x + 0.02, 0.05, z), 0.05, 0.05, rubber, seg=8)
for (x, z) in [(2.6, 3.2), (3.3, 3.6), (-3.4, 3.9)]:
    gbox(M, (x, 0.02, z), (0.4, 0.04, 0.4), black)
    gcyl(M, (x, 0.04, z), (x, 0.72, z), 0.16, 0.025, cone_o, seg=16)
    lathe(M, (x, 0.0, z), [(0.115, 0.36), (0.09, 0.46)], white, seg=16)
gcyl(M, (-7.6, 0.75, -3.3), (-7.6, 1.3, -3.3), 0.09, 0.09, red, seg=12)
gbox(M, (-7.6, 1.36, -3.3), (0.06, 0.08, 0.06), black)

# ---- High windows on the left wall (warm late light).
for z in (-4.2, -0.6, 3.0):
    gbox(M, (-7.97, 4.0, z), (0.05, 1.1, 2.4), glass)
    for dz in (-1.2, -0.4, 0.4, 1.2):
        gbox(M, (-7.94, 4.0, z + dz), (0.06, 1.16, 0.06), dark_steel)
    gbox(M, (-7.94, 4.0, z), (0.06, 0.06, 2.46), dark_steel)

# ---- Pennant bunting between the beams.
cols = [red, white, yellow, blue]
for line, (z0, z1) in enumerate([(-6.0, 4.5)]):
    for side in (-2.4, 2.4):
        n = 18
        for k in range(n):
            t0, t1 = k / n, (k + 0.8) / n
            p0 = Vector((side, 4.95 - math.sin(t0 * math.pi) * 0.5, z0 + (z1 - z0) * t0))
            p1 = Vector((side, 4.95 - math.sin(t1 * math.pi) * 0.5, z0 + (z1 - z0) * t1))
            tip = (p0 + p1) / 2 + Vector((0, -0.32, 0))
            M.face([G(*p0), G(*p1), G(*tip)], cols[k % 4])
            M.face([G(*p1), G(*p0), G(*tip)], cols[k % 4])

M.build(smooth_angle=40)
export('garage', OUT, PREVIEW)
