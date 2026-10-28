"""The race buggy (with its helmeted driver), modelled in Blender and exported as public/models/cars/buggy*.glb.

Contract with the game (src/gfx/kartView.ts): forward is -Y in Blender (+Z in glTF), wheels are separate
nodes named wheel_front_left / wheel_front_right / wheel_back_left / wheel_back_right with their origin at
the hub, and materials named paint / accent / helmet / suit take each driver's colours. Every part carries
baked ambient occlusion in its vertex colours (COLOR_0), which the game multiplies into the shading.

Built as a production asset: subdivided paint panels, bevelled hard-surface parts with weighted normals,
filleted tube work (roll cage, bumpers, exhausts, A-arms), beadlock wheels with brake discs, a bucket seat
with harness, dash, spare wheel, light pods, mirrors, mud flaps, an antenna flag and 3D-text decals.

Usage: blender -b --python tools/blender/buggy.py -- OUT_DIR [PREVIEW_DIR]
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Mesh, material, reset  # noqa: E402
import human  # noqa: E402

# The seated driver is a MakeHuman person when its CC0 data is installed (tools/fetch_makehuman.sh).
HUMAN = os.path.isdir(human.DATA)
if HUMAN:
    from driver import cockpit_driver  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/cars'
PREVIEW = argv[1] if len(argv) > 1 else None

WB_F, WB_R = -1.32, 1.36   # axle positions along Y (front is -Y)
TRACK = 0.94               # half track (wheel centre X)
R_T, W_T = 0.45, 0.42      # tyre radius and width


# ---------------------------------------------------------------- helpers

def finish(ob, subsurf=0, bevel=0.0, weighted=True):
    """Modifiers applied on export: subdivision for paint panels, bevel + weighted normals for hard parts."""
    if subsurf:
        s = ob.modifiers.new('subd', 'SUBSURF')
        s.levels = s.render_levels = subsurf
    if bevel:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 2
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
        b.harden_normals = True
    if weighted and not subsurf:
        w = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
    return ob


def tube(name, pts, r, mat, bend=0.12, sides=2):
    """Round tube along a polyline with filleted bends (like bent chromoly), as a mesh object."""
    pts = [Vector(p) for p in pts]
    path = [pts[0]]
    for a, p, b in zip(pts, pts[1:], pts[2:]):
        d1, d2 = (p - a), (b - p)
        t = min(bend, d1.length * 0.45, d2.length * 0.45)
        s, e = p - d1.normalized() * t, p + d2.normalized() * t
        for k in range(7):
            u = k / 6
            path.append(s * (1 - u) ** 2 + p * 2 * u * (1 - u) + e * u * u)
    path.append(pts[-1])
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = sides
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(path) - 1)
    for i, p in enumerate(path):
        sp.points[i].co = (p.x, p.y, p.z, 1)
    tmp = bpy.data.objects.new(name + '_c', cu)
    bpy.context.scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    me.materials.clear()
    me.materials.append(mat)
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def text(name, s, at, rot, size, mat, depth=0.004, align='CENTER'):
    """Raised 3D lettering (decals without textures)."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = s
    cu.size = size
    cu.extrude = depth
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.resolution_u = 3
    tmp = bpy.data.objects.new(name + '_t', cu)
    bpy.context.scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    me.transform(Matrix.Translation(at) @ rot)
    me.materials.clear()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def side_text(sx):
    """Rotation for lettering standing on a side face, readable from that side (+X for sx = 1)."""
    return Matrix.Rotation(sx * math.pi / 2, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X')


def loft(M, sections, m, cap_front=False, cap_back=False):
    """sections: list of (y, [(x, z) ...]) half-profiles bottom-centre -> top-centre, mirrored across x = 0."""
    rows = []
    for y, half in sections:
        right = [Vector((x, y, z)) for x, z in half]
        left = [Vector((-x, y, z)) for x, z in reversed(half[1:-1])]
        rows.append(right + left)
    M.grid(rows, m, cap_start=cap_front, cap_end=cap_back)


def super_profile(w, z0, z1, n=14, p=2.6):
    """Half cross-section: bottom centre -> side -> top centre, superellipse rounded."""
    pts = []
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        x = w * math.copysign(abs(c) ** (2 / p), c)
        zc, hz = (z0 + z1) / 2, (z1 - z0) / 2
        z = zc + hz * math.copysign(abs(s) ** (2 / p), s)
        pts.append((max(x, 0.0) if i not in (0, n) else 0.0, z))
    return pts


def annulus(M, x0, x1, r_in, r_out, m, X, seg=48):
    """Flat-faced ring (washer) on the wheel axle between axial positions x0 (face) and x1 (back)."""
    rings = []
    for x, r in ((x1, r_out), (x0, r_out), (x0, r_in), (x1, r_in)):
        rings.append([X((x, math.cos(math.tau * i / seg) * r, math.sin(math.tau * i / seg) * r)) for i in range(seg)])
    M.grid(rings + [rings[0]], m)


def helix(M, a, b, r, wire, turns, m):
    a, b = Vector(a), Vector(b)
    axis = b - a
    d = axis.normalized()
    t = d.orthogonal().normalized()
    u = d.cross(t)
    n = int(turns * 10)
    pts = [a + d * (axis.length * k / n) + (t * math.cos(math.tau * turns * k / n) + u * math.sin(math.tau * turns * k / n)) * r for k in range(n + 1)]
    for p0, p1 in zip(pts, pts[1:]):
        M.cyl(p0, p1, wire, wire, m, seg=4, caps=False)


# ---------------------------------------------------------------- wheel

def wheel_mesh(M, mats, at=Vector(), rot=Matrix.Identity(4), rr_scale=1.0):
    """Off-road tyre (deep staggered lugs, rounded shoulders), beadlock rim with bolts, six spokes, brake disc and
    caliper. Axle along X, hub at `at` after `rot`."""
    def X(p):
        return (rot @ Vector(p).to_4d()).to_3d() + at

    tyre, rim, hub, dark = mats['tire'], mats['rim'], mats['chrome'], mats['dark']
    seg = 72
    prof = [(-0.5, 0.30), (-0.52, 0.36), (-0.5, 0.41), (-0.44, 0.445), (-0.3, 0.455), (-0.1, 0.458), (0.1, 0.458),
            (0.3, 0.455), (0.44, 0.445), (0.5, 0.41), (0.52, 0.36), (0.5, 0.30)]
    rows = []
    for k in range(seg):
        th = math.tau * k / seg
        lug = (k // 3) % 2
        ring = []
        for j, (a, r) in enumerate(prof):
            on = (lug == 0) if a < 0 else (lug == 1)
            if 2 <= j <= 9 and on:
                r += 0.04 if 3 <= j <= 8 else 0.022
            if 4 <= j <= 7 and (k // 3) % 4 == 2:
                r += 0.018  # centre blocks
            ring.append(X((a * W_T, math.cos(th) * r * R_T / 0.458, math.sin(th) * r * R_T / 0.458)))
        rows.append(ring)
    M.grid([[rows[k][j] for k in range(seg)] for j in range(len(prof))], tyre)
    rr = R_T * 0.62 * rr_scale
    # Rim: barrel, outer lip, beadlock ring with bolts (rings, so the spokes show through).
    M.cyl(X((W_T * 0.44, 0, 0)), X((-W_T * 0.44, 0, 0)), rr * 0.97, rr * 0.97, dark, seg=48, caps=False)
    annulus(M, W_T * 0.46, W_T * 0.38, rr * 0.9, rr * 1.04, rim, X)
    annulus(M, -W_T * 0.46, -W_T * 0.38, rr * 0.9, rr * 1.04, rim, X)
    annulus(M, W_T * 0.49, W_T * 0.46, rr * 0.93, rr * 1.08, hub, X)
    for k in range(16):
        a = math.tau * k / 16
        M.cyl(X((W_T * 0.49, math.cos(a) * rr * 1.0, math.sin(a) * rr * 1.0)), X((W_T * 0.515, math.cos(a) * rr, math.sin(a) * rr)),
              0.012, 0.012, dark, seg=6)
    # Six spokes, dished, and the centre hub.
    for k in range(6):
        a = math.tau * k / 6
        d = Vector((0, math.cos(a), math.sin(a)))
        M.cyl(X(Vector((W_T * 0.44, 0, 0)) + d * 0.075), X(Vector((W_T * 0.38, 0, 0)) + d * (rr * 0.93)), 0.032, 0.022, rim, seg=8)
    M.cyl(X((W_T * 0.47, 0, 0)), X((W_T * 0.36, 0, 0)), 0.085, 0.1, hub, seg=20)
    M.cyl(X((W_T * 0.49, 0, 0)), X((W_T * 0.47, 0, 0)), 0.05, 0.07, rim, seg=20)
    for k in range(6):
        a = math.tau * (k + 0.5) / 6
        M.sphere(X((W_T * 0.475, math.cos(a) * 0.065, math.sin(a) * 0.065)), 0.011, dark, seg=6, rings=4)
    # Brake disc and caliper behind the spokes.
    M.cyl(X((W_T * 0.18, 0, 0)), X((W_T * 0.12, 0, 0)), rr * 0.78, rr * 0.78, hub, seg=40)
    M.box(X((W_T * 0.2, 0, rr * 0.72)), (0.09, 0.16, 0.07), mats['accent'], rot=rot.to_3x3())


def wheel(name, mats):
    M = Mesh(name)
    wheel_mesh(M, mats)
    return M.build(smooth_angle=48)


# ---------------------------------------------------------------- the car

VARIANTS = {
    'buggy': dict(roof=True, wing=True, tyre=1.0, track=1.0, pods=True, bar=True, scoop=False, nose=1.0),
    'buggy_open': dict(roof=False, wing=False, tyre=0.95, track=0.96, pods=False, bar=False, scoop=False, nose=0.9),
    'buggy_trophy': dict(roof=True, wing=False, tyre=1.15, track=1.08, pods=True, bar=True, scoop=True, nose=1.1),
    'buggy_rally': dict(roof=True, wing=True, tyre=0.92, track=0.98, pods=True, bar=False, scoop=True, nose=1.0, closed=True),
}


def build(name='buggy', v=VARIANTS['buggy']):
    global R_T, W_T, TRACK
    R_T, W_T, TRACK = 0.45 * v['tyre'], 0.42 * v['tyre'], 0.94 * v['track']
    reset()
    mats = dict(
        paint=material('paint', 0x2a62e8, 0.25),
        accent=material('accent', 0xff8a1f, 0.3),
        helmet=material('helmet', 0xff8a1f, 0.2),
        suit=material('suit', 0x2a62e8, 0.7),
        glove=material('glove', 0x1a1c20, 0.6),
        visor=material('visor', 0x101820, 0.05, 0.6),
        dark=material('carbon', 0x1a1c20, 0.42, 0.25),
        satin=material('satin', 0x2a2d33, 0.55, 0.6),
        chrome=material('chrome', 0xd8dde4, 0.12, 1.0),
        rim=material('rim', 0xffc24a, 0.22, 1.0),
        tire=material('tire', 0x1e1e20, 0.88),
        seat=material('seat', 0x222428, 0.8),
        spring=material('spring', 0xff6a1a, 0.35, 0.4),
        light=material('light', 0xffffff, 0.2, emit=0xf4f8ff, strength=12.0),
        led=material('led', 0xfff2c0, 0.2, emit=0xffe6a0, strength=14.0),
        tail=material('tail', 0xff2020, 0.3, emit=0xff2a2a, strength=6.0),
        gauge=material('gauge', 0xffffff, 0.3, emit=0xdff4ff, strength=3.0),
        white=material('decal', 0xf6f6f2, 0.4),
        skin=material('skin', 0xc89070, 0.6),
    )
    P = mats
    decal_on = []                # flat lettering to shrink-wrap onto the paint
    shell = Mesh('shell')        # paint panels: subdivided
    hard = Mesh('hard')          # hard-surface parts: bevelled
    fine = Mesh('fine')          # small details

    # --- Nose: bumper to cowl, smooth superellipse sections.
    nose = []
    for k in range(13):
        t = k / 12
        y = -0.55 - (1.55 * v['nose']) * (1 - t)
        w = 0.5 + 0.34 * math.sin(t * math.pi / 2)
        z0 = 0.34 + 0.02 * t
        z1 = 0.62 + 0.42 * t ** 1.4
        nose.append((y, super_profile(w, z0, z1, p=2.8 if k else 2.3)))
    loft(shell, nose, P['paint'], cap_front=True)
    # Cowl lip and dash top.
    hard.box((0, -0.52, 1.02), (1.5, 0.12, 0.08), P['dark'])

    # --- Side pods with intake grilles.
    for sx in (-1, 1):
        pod = []
        for k in range(10):
            t = k / 9
            y = -0.6 + t * 1.35
            bulge = 0.04 * math.sin(math.pi * t)
            pod.append((y, [(0.0, 0.34), (0.16, 0.32), (0.3 + bulge, 0.36), (0.37 + bulge, 0.55), (0.33 + bulge, 0.77), (0.16, 0.84), (0.0, 0.84)]))
        rows = [[Vector((sx * (0.55 + x), y, z)) for x, z in half] for y, half in pod]
        shell.grid(rows, P['paint'], closed_u=False)
        # Intake: dark recess with slats.
        hard.box((sx * 0.93, 0.36, 0.62), (0.04, 0.52, 0.22), P['dark'])
        for k in range(6):
            fine.box((sx * 0.955, 0.14 + k * 0.088, 0.62), (0.02, 0.022, 0.2), P['satin'])
        # Accent sill stripe and race-number roundel.
        hard.box((sx * 0.9, -0.15, 0.74), (0.06, 0.74, 0.05), P['accent'])
        fine.cyl((sx * 0.94, -0.15, 0.56), (sx * 0.955, -0.15, 0.56), 0.17, 0.17, P['white'], seg=32)

    # --- Engine cover with louvres and a spare wheel on top.
    rear = []
    for k in range(11):
        t = k / 10
        y = 0.6 + t * 1.5
        w = 0.82 - 0.12 * t
        z1 = 1.12 - 0.32 * t ** 1.3
        rear.append((y, super_profile(w, 0.34, z1, p=2.6)))
    loft(shell, rear, P['paint'], cap_back=True)
    for k in range(5):
        fine.box((0, 0.98 + k * 0.12, 1.1 - k * 0.035), (0.62, 0.05, 0.03), P['dark'], rot=Matrix.Rotation(math.radians(-14), 3, 'X'))
    if not v['scoop']:
        spare = Matrix.Translation((0, 1.62, 1.02)) @ Matrix.Rotation(math.radians(70), 4, 'Y') @ Matrix.Rotation(math.radians(-22), 4, 'Z')
        sw = Mesh('spare')
        wheel_mesh(sw, mats, at=Vector((0, 1.6, 1.02)), rot=Matrix.Rotation(math.radians(90), 4, 'Y') @ Matrix.Rotation(math.radians(-18), 4, 'X'), rr_scale=0.95)
        finish(sw.build(smooth_angle=48))
        del spare
        for sx in (-1, 1):
            tube(f'spare_mount{sx}', [(sx * 0.32, 1.2, 1.0), (sx * 0.3, 1.6, 0.92), (sx * 0.26, 1.98, 0.86)], 0.022, P['dark'])

    # --- Floor pan, skid plate, bumpers, diffuser.
    hard.box((0, 0, 0.3), (1.25, 3.9, 0.08), P['dark'])
    hard.box((0, -2.08, 0.31), (0.96, 0.32, 0.06), P['satin'])
    for k in range(5):
        fine.sphere((-0.36 + k * 0.18, -2.2, 0.345), 0.014, P['chrome'], seg=8, rings=4)
    tube('bumper_f', [(-0.66, -2.05, 0.4), (-0.52, -2.26, 0.5), (0.52, -2.26, 0.5), (0.66, -2.05, 0.4)], 0.045, P['chrome'], bend=0.14)
    tube('bumper_f2', [(-0.48, -2.24, 0.5), (-0.42, -2.18, 0.82), (0.42, -2.18, 0.82), (0.48, -2.24, 0.5)], 0.032, P['chrome'], bend=0.12)
    hard.box((0, 2.12, 0.42), (1.3, 0.12, 0.18), P['dark'])
    for k in range(5):
        fine.box((-0.4 + k * 0.2, 2.16, 0.36), (0.03, 0.14, 0.12), P['satin'])
    for sx in (-1, 1):
        # Tow hooks.
        tube(f'tow_f{sx}', [(sx * 0.3, -2.2, 0.36), (sx * 0.3, -2.3, 0.36), (sx * 0.3, -2.3, 0.44)], 0.018, P['accent'], bend=0.05)

    # --- Lights: headlights with chrome bezels, LED brows, tail lights.
    for sx in (-1, 1):
        fine.cyl((sx * 0.33, -2.0, 0.6), (sx * 0.33, -2.12, 0.6), 0.11, 0.11, P['chrome'], seg=32)
        fine.cyl((sx * 0.33, -2.11, 0.6), (sx * 0.33, -2.125, 0.6), 0.09, 0.09, P['light'], seg=32)
        hard.box((sx * 0.55, 2.11, 0.8), (0.22, 0.06, 0.09), P['tail'])

    # --- Roll cage: bent chromoly tubes.
    r = 0.042
    tube('hoop', [(-0.74, 0.55, 0.8), (-0.66, 0.5, 1.72), (0.66, 0.5, 1.72), (0.74, 0.55, 0.8)], r, P['dark'], bend=0.18)
    for sx in (-1, 1):
        tube(f'apillar{sx}', [(sx * 0.72, -0.55, 1.0), (sx * 0.64, -0.18, 1.72), (sx * 0.66, 0.5, 1.72)], r, P['dark'], bend=0.2)
        tube(f'brace{sx}', [(sx * 0.66, 0.5, 1.72), (sx * 0.6, 1.55, 1.0)], r, P['dark'])
        tube(f'door{sx}', [(sx * 0.72, -0.55, 1.0), (sx * 0.78, 0.0, 0.92), (sx * 0.74, 0.55, 0.8)], r * 0.9, P['dark'], bend=0.15)
        # Mirrors on the A-pillars.
        hard.box((sx * 0.8, -0.32, 1.42), (0.16, 0.05, 0.1), P['paint'])
        fine.box((sx * 0.8, -0.345, 1.42), (0.13, 0.008, 0.075), P['chrome'])
        tube(f'mirror_arm{sx}', [(sx * 0.67, -0.3, 1.45), (sx * 0.73, -0.32, 1.43)], 0.012, P['dark'])
    tube('crossbar', [(-0.64, -0.18, 1.72), (0.64, -0.18, 1.72)], r, P['dark'])
    tube('diag', [(-0.66, 0.5, 1.72), (0.7, 0.53, 0.95)], r * 0.85, P['dark'])
    if v['roof']:
        hard.box((0, 0.16, 1.77), (1.22, 0.7, 0.05), P['paint'])
    if v['bar']:
        # Light bar with four round pods.
        hard.box((0, -0.18, 1.82), (1.1, 0.1, 0.06), P['dark'])
        for k in range(4):
            x = -0.42 + k * 0.28
            fine.cyl((x, -0.12, 1.88), (x, -0.27, 1.88), 0.075, 0.075, P['dark'], seg=24)
            fine.cyl((x, -0.265, 1.88), (x, -0.28, 1.88), 0.07, 0.07, P['chrome'], seg=24)
            fine.cyl((x, -0.275, 1.88), (x, -0.285, 1.88), 0.058, 0.058, P['led'], seg=24)
    if v['scoop']:
        hard.box((0, 0.45, 1.88), (0.5, 0.5, 0.18), P['accent'])
        hard.box((0, 0.2, 1.88), (0.42, 0.03, 0.12), P['dark'])
    if v.get('closed'):
        for sx in (-1, 1):
            shell.face([Vector((sx * 0.73, -0.5, 0.85)), Vector((sx * 0.74, 0.5, 0.82)), Vector((sx * 0.66, 0.48, 1.35)), Vector((sx * 0.68, -0.22, 1.4))], P['paint'])
    # Antenna with a pennant in the accent colour.
    tube('antenna', [(0.6, 1.5, 1.05), (0.62, 1.6, 2.35)], 0.008, P['dark'])
    fine.face([Vector((0.62, 1.6, 2.33)), Vector((0.62, 1.95, 2.25)), Vector((0.62, 1.6, 2.15))], P['accent'])
    fine.face([Vector((0.62, 1.6, 2.15)), Vector((0.62, 1.95, 2.25)), Vector((0.62, 1.6, 2.33))], P['accent'])

    # --- Rear wing on struts with lettered endplates.
    if v['wing']:
        for sx in (-1, 1):
            hard.box((sx * 0.92, 1.95, 1.36), (0.04, 0.56, 0.46), P['paint'])
            tube(f'wing_strut{sx}', [(sx * 0.35, 1.7, 0.98), (sx * 0.35, 1.92, 1.42)], 0.028, P['dark'])
        wing = []
        for k in range(9):
            x = -0.9 + k * 1.8 / 8
            wing.append([Vector((x, 1.7, 1.48)), Vector((x, 1.95, 1.54)), Vector((x, 2.2, 1.46)), Vector((x, 1.95, 1.42))])
        shell.grid([[w[i] for w in wing] for i in range(4)] + [[wing[k][0] for k in range(9)]], P['accent'], closed_u=False)
        for sx in (-1, 1):
            text(f'wing_txt{sx}', 'WBR', Vector((sx * 0.943, 1.95, 1.36)), side_text(sx), 0.16, P['white'])

    # --- Exhausts: bent pipes out of the engine bay.
    for sx in (-1, 1):
        tube(f'exhaust{sx}', [(sx * 0.42, 1.2, 0.62), (sx * 0.48, 1.75, 0.72), (sx * 0.5, 2.22, 0.88)], 0.055, P['chrome'], bend=0.2)
        fine.cyl((sx * 0.5, 2.2, 0.875), (sx * 0.51, 2.27, 0.89), 0.065, 0.065, P['dark'], seg=20)

    # --- Suspension: tubular A-arms and coil-overs with reservoirs; fender arches.
    for y in (WB_F, WB_R):
        for sx in (-1, 1):
            hubp = Vector((sx * (TRACK - 0.22), y, R_T))
            tube(f'arm_lo{sx}{y}', [(sx * 0.4, y - 0.2, 0.38), hubp + Vector((0, 0, -0.06)), (sx * 0.4, y + 0.2, 0.38)], 0.026, P['dark'], bend=0.06)
            tube(f'arm_hi{sx}{y}', [(sx * 0.42, y - 0.17, 0.72), hubp + Vector((0, 0, 0.12)), (sx * 0.42, y + 0.17, 0.72)], 0.022, P['dark'], bend=0.06)
            top = Vector((sx * 0.5, y, 1.02))
            bot = hubp + Vector((-sx * 0.05, 0, 0.05))
            fine.cyl(bot, top, 0.028, 0.028, P['chrome'], seg=12)
            fine.cyl(top + (bot - top) * 0.05, top + (bot - top) * 0.32, 0.045, 0.045, P['satin'], seg=14)
            fine.cyl(top + Vector((0, 0.09, 0)), top + Vector((0, 0.09, -0.22)), 0.03, 0.03, P['spring'], seg=12)
            helix(fine, bot + (top - bot) * 0.12, bot + (top - bot) * 0.82, 0.075, 0.016, 7, P['spring'])
            arch = []
            for k in range(21):
                a = math.radians(10 + 160 * k / 20)
                ri, ro = 0.535 * v['tyre'] / 1.0 + 0.04, 0.585 * v['tyre'] + 0.04
                xi, xo = TRACK - 0.2, TRACK + 0.24 - 0.05 * abs(math.cos(a))
                arch.append([Vector((sx * xi, y + math.cos(a) * ri, R_T + math.sin(a) * ri)),
                             Vector((sx * xo, y + math.cos(a) * ri, R_T + math.sin(a) * ri)),
                             Vector((sx * xo, y + math.cos(a) * ro, R_T + math.sin(a) * ro + 0.02)),
                             Vector((sx * xi, y + math.cos(a) * ro, R_T + math.sin(a) * ro + 0.02))])
            shell.grid([[row[i] for row in arch] for i in range(4)] + [[row[0] for row in arch]], P['accent'], closed_u=False)
            if y > 0:
                # Mud flap behind the rear wheel.
                hard.box((sx * TRACK, y + 0.62, 0.32), (0.4, 0.02, 0.36), P['tire'])
                text(f'flap{sx}', 'WBR', Vector((sx * TRACK, y + 0.632, 0.36)), Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'), 0.1, P['white'])

    # --- Cockpit: bucket seat with harness, dash with gauges, steering wheel.
    seat = []
    for k in range(9):
        t = k / 8
        z = 0.47 + t * 0.78
        w = 0.27 + 0.05 * math.sin(math.pi * t)
        seat.append([Vector((x * w, 0.33 + 0.08 * t + 0.04 * abs(x), z)) for x in (-1, -0.82, -0.4, 0, 0.4, 0.82, 1)])
    rows = seat + [[p + Vector((0, 0.06, 0)) for p in seat[-1]]]
    hard.grid(rows, P['seat'], closed_u=False)
    for sx in (-1, 1):
        hard.box((sx * 0.25, 0.28, 1.0), (0.06, 0.12, 0.45), P['seat'])     # side bolsters
        fine.box((sx * 0.12, 0.22, 1.05), (0.06, 0.02, 0.5), P['accent'], rot=Matrix.Rotation(math.radians(-8), 3, 'X'))  # harness
    hard.box((0, 0.15, 0.44), (0.56, 0.48, 0.08), P['seat'])
    hard.box((0, -0.47, 0.95), (1.2, 0.2, 0.14), P['dark'])
    for k, x in enumerate((-0.32, 0.0, 0.32)):
        fine.cyl((x, -0.37, 1.0), (x, -0.36, 1.0), 0.055 if k != 1 else 0.07, 0.055 if k != 1 else 0.07, P['chrome'], seg=24)
        fine.cyl((x, -0.36, 1.0), (x, -0.355, 1.0), 0.045 if k != 1 else 0.06, 0.045 if k != 1 else 0.06, P['gauge'], seg=24)
    sw_c = Vector((0, -0.3, 1.02))
    ring = [sw_c + Vector((math.cos(a) * 0.17, math.sin(a) * 0.17 * 0.5, math.sin(a) * 0.17 * 0.86)) for a in [math.tau * k / 24 for k in range(25)]]
    tube('steer_rim', ring, 0.02, P['dark'], bend=0.01, sides=2)
    for a in (math.radians(200), math.radians(340), math.radians(90)):
        tube(f'sw_spoke{a:.1f}', [sw_c, sw_c + Vector((math.cos(a) * 0.16, math.sin(a) * 0.08, math.sin(a) * 0.14))], 0.012, P['satin'])
    tube('column', [sw_c, sw_c + Vector((0, -0.25, -0.2))], 0.02, P['satin'])

    # Driver: a MakeHuman person in a race suit when the data is there.
    helmet_c = Vector((0, 0.06, 1.46))
    if HUMAN:
        _, head = cockpit_driver({'suit': P['suit'], 'glove': P['glove']}, seat=(0, 0.17, 0.6),
                                 wheel_hands=((0.15, -0.3, 1.05), (-0.15, -0.3, 1.05)),
                                 pedals=((0.14, -0.78, 0.5), (-0.14, -0.78, 0.5)))
        helmet_c = head + Vector((0, 0.0, 0.03))
    else:
        fine.cyl((0, 0.2, 0.55), (0, 0.1, 1.2), 0.22, 0.2, P['suit'], seg=12)
    hk = 0.9 if HUMAN else 1.0
    helm = Mesh('helmet')
    helm.sphere(helmet_c, 0.19 * hk, P['helmet'], seg=32, rings=20, scale=(0.95, 1.08, 1.0))
    helm.sphere(helmet_c + Vector((0, -0.095, 0.01)) * hk, 0.165 * hk, P['visor'], seg=28, rings=16, scale=(0.92, 0.78, 0.55))
    helm.box(helmet_c + Vector((0, 0.08, 0.18)) * hk, (0.08 * hk, 0.22 * hk, 0.04 * hk), P['accent'])
    helm.cyl(helmet_c + Vector((0, 0.01, -0.17)) * hk, helmet_c + Vector((0, 0.02, -0.24)) * hk, 0.1 * hk, 0.11 * hk, P['dark'], seg=24)
    finish(helm.build(smooth_angle=60), weighted=False)

    # Lettering along the nose, following its slope.
    tn = 1 - 0.7 / (1.55 * v['nose'])
    zn = 0.62 + 0.42 * tn ** 1.4
    slope = math.atan(0.42 * 1.4 * tn ** 0.4 / (1.55 * v['nose']))
    nt = text('nose_txt', 'WORLD BUGGY RACING', Vector((0, -1.25, zn + 0.03)), Matrix.Rotation(slope, 4, 'X'), 0.075, P['white'], depth=0.0)
    decal_on.append(nt)

    sh = finish(shell.build(smooth_angle=60), subsurf=1)
    for d in decal_on:
        # Lay flat lettering onto the curved panel.
        sw = d.modifiers.new('wrap', 'SHRINKWRAP')
        sw.target = sh
        sw.wrap_method = 'NEAREST_SURFACEPOINT'
        sw.wrap_mode = 'OUTSIDE_SURFACE'
        sw.offset = 0.004
    finish(hard.build(smooth_angle=35), bevel=0.012)
    finish(fine.build(smooth_angle=40))

    # --- Wheels as separate nodes.
    for wname, y, sx in (('wheel_front_left', WB_F, -1), ('wheel_front_right', WB_F, 1), ('wheel_back_left', WB_R, -1), ('wheel_back_right', WB_R, 1)):
        ob = wheel(wname, mats)
        if sx < 0:
            # Mirror the geometry (rim outward) rather than rotating: the game steers with rotation.y.
            bpy.ops.object.select_all(action='DESELECT')
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            ob.scale.x = -1
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        ob.location = (sx * TRACK, y, R_T)
    bake_ao()
    export(name)
    if PREVIEW:
        render_preview(name)


def bake_ao():
    """Apply the modifiers, then bake ambient occlusion into each part's vertex colours (COLOR_0). Wheels are baked
    on their own (they spin and steer), the rest of the car together."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 48
    sc.cycles.device = 'CPU'
    meshes = [o for o in sc.objects if o.type == 'MESH']
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in meshes:
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        ob.modifiers.clear()
        old = ob.data
        ob.data = me
        bpy.data.meshes.remove(old)
        for a in list(me.color_attributes):
            me.color_attributes.remove(a)
        me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
        me.color_attributes.active_color = me.color_attributes['Col']
    wheels = [o for o in meshes if o.name.startswith('wheel_')]
    parts = [o for o in meshes if o not in wheels]
    with bpy.context.temp_override(active_object=parts[0], selected_editable_objects=parts):
        bpy.ops.object.join()
    body = [parts[0]]
    body[0].name = body[0].data.name = 'body'
    meshes = body + wheels
    for group in [body] + [[w] for w in wheels]:
        for o in meshes:
            o.hide_render = o not in group
        for target in group:
            bpy.ops.object.select_all(action='DESELECT')
            target.select_set(True)
            bpy.context.view_layer.objects.active = target
            bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    for o in meshes:
        o.hide_render = False
        # Soften: AO reads as contact shadow, not soot.
        col = o.data.color_attributes['Col']
        for d in col.data:
            a = d.color[0]
            v = 0.32 + 0.68 * a
            d.color = (v, v, v, 1.0)


def export(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{name}.glb')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.context.scene.objects if o.type == 'MESH')
    print(f'EXPORT {name}: {os.path.getsize(path) // 1024} KB, ~{tris} tris')


def render_preview(name='buggy'):
    sc = bpy.context.scene
    # Show the baked AO the way the game does: base colour x vertex colour.
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        nt = m.node_tree
        b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b is None or b.inputs['Base Color'].is_linked:
            continue
        vc = nt.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[6].default_value = b.inputs['Base Color'].default_value
        nt.links.new(vc.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.lens = 55
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.0
    sun.data.color = (1.0, 0.82, 0.64)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-40))
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.45, 0.6, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    sc.world = w
    bpy.ops.mesh.primitive_plane_add(size=40)
    bpy.context.active_object.data.materials.append(material('ground', 0x3a3c42, 0.35))
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 600
    sc.view_settings.view_transform = 'AgX'
    for shot, loc, look in ((f'{name}_front', (3.4, -5.0, 2.0), (0, -0.2, 0.8)), (f'{name}_rear', (-3.6, 4.6, 2.3), (0, 0.3, 0.9)),
                            (f'{name}_close', (1.9, -2.6, 1.9), (0.2, -0.4, 0.9))):
        cam.location = loc
        cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = cam
        sc.render.filepath = os.path.join(PREVIEW, f'{shot}.png')
        bpy.ops.render.render(write_still=True)


ONLY = argv[2:] if len(argv) > 2 else list(VARIANTS)
for nm in ONLY:
    build(nm, VARIANTS[nm])
