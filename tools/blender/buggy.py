"""The race buggy (with its helmeted driver), modelled in Blender and exported as public/models/cars/buggy.glb.

Contract with the game (src/gfx/kartView.ts): forward is -Y in Blender (+Z in glTF), wheels are separate
nodes named wheel_front_left / wheel_front_right / wheel_back_left / wheel_back_right with their origin at
the hub, and materials named paint / accent / helmet / suit take each driver's colours.

Usage: blender -b --python tools/blender/buggy.py -- OUT_DIR [PREVIEW_DIR]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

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


def loft(M, sections, m, cap_front=False, cap_back=False):
    """sections: list of (y, [ (x, z) ... ]) half-profiles from the bottom-centre round to the top-centre;
    mirrored to a closed ring across x = 0."""
    rows = []
    for y, half in sections:
        right = [Vector((x, y, z)) for x, z in half]
        left = [Vector((-x, y, z)) for x, z in reversed(half[1:-1])]
        rows.append(right + left)
    M.grid(rows, m, cap_start=cap_front, cap_end=cap_back)


def super_profile(w, z0, z1, n=9, p=2.6, flat=0.0):
    """Half cross-section: bottom centre -> side -> top centre, superellipse rounded."""
    pts = []
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        x = w * math.copysign(abs(c) ** (2 / p), c)
        zc = (z0 + z1) / 2
        hz = (z1 - z0) / 2
        z = zc + hz * math.copysign(abs(s) ** (2 / p), s)
        pts.append((max(x, 0.0) if i not in (0, n) else 0.0, z))
    return pts


def tube_path(M, pts, r, m, seg=8):
    for a, b in zip(pts, pts[1:]):
        M.cyl(a, b, r, r, m, seg=seg)
    for p in pts[1:-1]:
        M.sphere(p, r * 1.02, m, seg=seg, rings=6)


def helix(M, a, b, r, wire, turns, m):
    a, b = Vector(a), Vector(b)
    axis = (b - a)
    L = axis.length
    d = axis.normalized()
    t = d.orthogonal().normalized()
    u = d.cross(t)
    n = int(turns * 10)
    pts = [a + d * (L * k / n) + (t * math.cos(math.tau * turns * k / n) + u * math.sin(math.tau * turns * k / n)) * r for k in range(n + 1)]
    for p0, p1 in zip(pts, pts[1:]):
        M.cyl(p0, p1, wire, wire, m, seg=5, caps=False)


def wheel(name, mats):
    """Chunky off-road tyre with staggered tread blocks and a five-spoke rim; hub at the origin, axle along X."""
    M = Mesh(name)
    tyre, rim, hub = mats['tire'], mats['rim'], mats['chrome']
    seg = 72
    # Profile across the tyre width (axial a, radial r), outside to inside.
    prof = [(-0.5, 0.29), (-0.5, 0.36), (-0.47, 0.42), (-0.4, 0.45), (-0.2, 0.455), (0.0, 0.455), (0.2, 0.455), (0.4, 0.45), (0.47, 0.42), (0.5, 0.36), (0.5, 0.29)]
    rows = []
    for k in range(seg):
        th = math.tau * k / seg
        block = (k // 3) % 2
        ring = []
        for j, (a, r) in enumerate(prof):
            on = (block == 0) if a < 0 else (block == 1)
            if 2 <= j <= 8 and on:
                r += 0.032
            ring.append(Vector((a * W_T, math.cos(th) * r * R_T / 0.455, math.sin(th) * r * R_T / 0.455)))
        rows.append(ring)
    # grid over theta (closed) with profile across: transpose so rings run along theta.
    cols = [[rows[k][j] for k in range(seg)] for j in range(len(prof))]
    M.grid(cols, tyre)
    # Rim: dish, five spokes, hub.
    rr = R_T * 0.64
    for sx in (-1, 1):
        M.cyl((sx * W_T * 0.44, 0, 0), (sx * W_T * 0.36, 0, 0), rr, rr * 0.92, rim, seg=24)
    M.cyl((W_T * 0.36, 0, 0), (-W_T * 0.36, 0, 0), rr * 0.95, rr * 0.95, mats['dark'], seg=24, caps=False)
    M.cyl((W_T * 0.47, 0, 0), (W_T * 0.4, 0, 0), 0.08, 0.1, hub, seg=12)
    for k in range(5):
        a = math.tau * k / 5
        d = Vector((0, math.cos(a), math.sin(a)))
        M.cyl(Vector((W_T * 0.45, 0, 0)) + d * 0.07, Vector((W_T * 0.42, 0, 0)) + d * (rr * 0.92), 0.035, 0.028, rim, seg=6)
    for k in range(10):
        a = math.tau * k / 10
        M.sphere((W_T * 0.45, math.cos(a) * rr * 0.86, math.sin(a) * rr * 0.86), 0.018, hub, seg=6, rings=4)
    return M.build(smooth_angle=50)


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
        dark=material('carbon', 0x16181c, 0.45, 0.3),
        chrome=material('chrome', 0xd8dde4, 0.12, 1.0),
        rim=material('rim', 0xffc24a, 0.2, 1.0),
        tire=material('tire', 0x1c1c1e, 0.85),
        spring=material('spring', 0xff6a1a, 0.35, 0.4),
        light=material('light', 0xffffff, 0.2, emit=0xf4f8ff, strength=12.0),
        led=material('led', 0xfff2c0, 0.2, emit=0xffe6a0, strength=14.0),
        tail=material('tail', 0xff2020, 0.3, emit=0xff2a2a, strength=6.0),
        white=material('decal', 0xf6f6f2, 0.4),
        skin=material('skin', 0xc89070, 0.6),
    )
    M = Mesh('body')
    P = mats
    # --- Nose: from the front bumper to the cowl.
    nose = []
    for k in range(9):
        t = k / 8
        y = -0.55 - (1.55 * v['nose']) * (1 - t)
        w = 0.5 + 0.34 * math.sin(t * math.pi / 2)
        z0 = 0.34 + 0.02 * t
        z1 = 0.62 + 0.42 * t ** 1.4
        nose.append((y, super_profile(w, z0, z1, p=2.8 if k else 2.2)))
    loft(M, nose, P['paint'], cap_front=True)
    # Cowl lip in front of the cockpit.
    M.box((0, -0.52, 1.02), (1.5, 0.12, 0.08), P['dark'])
    # --- Side pods along the cockpit, with intakes.
    for sx in (-1, 1):
        pod = []
        for k in range(7):
            t = k / 6
            y = -0.6 + t * 1.35
            pod.append((y, [(0.0, 0.34), (0.15, 0.32), (0.3, 0.34), (0.36, 0.55), (0.32, 0.78), (0.15, 0.84), (0.0, 0.84)]))
        rows = []
        for y, half in pod:
            rows.append([Vector((sx * (0.55 + x), y, z)) for x, z in half])
        M.grid(rows, P['paint'], closed_u=False, cap_start=False)
        M.box((sx * 0.9, 0.35, 0.62), (0.05, 0.5, 0.2), P['dark'])
        M.box((sx * 0.86, -0.15, 0.72), (0.08, 0.7, 0.06), P['accent'])
        # Race-number roundel.
        M.cyl((sx * 0.9, -0.15, 0.56), (sx * 0.92, -0.15, 0.56), 0.17, 0.17, P['white'], seg=20)
    # --- Engine cover behind the driver with a roof scoop.
    rear = []
    for k in range(8):
        t = k / 7
        y = 0.6 + t * 1.5
        w = 0.82 - 0.12 * t
        z1 = 1.12 - 0.32 * t ** 1.3
        rear.append((y, super_profile(w, 0.34, z1, p=2.6)))
    loft(M, rear, P['paint'], cap_back=True)
    for k in range(4):
        M.box((0, 1.0 + k * 0.22, 1.09 - k * 0.05), (0.9, 0.08, 0.06), P['dark'])
    M.box((0, 0.75, 1.18), (0.5, 0.3, 0.14), P['dark'])
    # Accent livery: stripe over the nose and engine cover.
    for y0, y1, z0, z1 in ((-2.05, -0.6, 0.66, 1.06), (0.65, 2.0, 1.13, 0.82)):
        n = 8
        for k in range(n):
            a, b = y0 + (y1 - y0) * k / n, y0 + (y1 - y0) * (k + 1) / n
            za, zb = z0 + (z1 - z0) * (k / n) ** 1.4, z0 + (z1 - z0) * ((k + 1) / n) ** 1.4
            M.face([Vector((-0.18, a, za + 0.012)), Vector((0.18, a, za + 0.012)), Vector((0.18, b, zb + 0.012)), Vector((-0.18, b, zb + 0.012))], P['accent'])
    # --- Floor pan, skid plate, front bumper tube, rear diffuser.
    M.box((0, 0, 0.3), (1.25, 3.9, 0.08), P['dark'])
    tube_path(M, [Vector((-0.6, -2.12, 0.42)), Vector((-0.45, -2.25, 0.5)), Vector((0.45, -2.25, 0.5)), Vector((0.6, -2.12, 0.42))], 0.045, P['chrome'])
    M.box((0, -2.1, 0.3), (0.9, 0.3, 0.06), P['dark'])
    M.box((0, 2.12, 0.42), (1.3, 0.12, 0.18), P['dark'])
    # --- Headlights, LED brows, tail lights.
    for sx in (-1, 1):
        M.cyl((sx * 0.33, -2.03, 0.6), (sx * 0.33, -2.12, 0.6), 0.1, 0.1, P['chrome'], seg=16)
        M.cyl((sx * 0.33, -2.1, 0.6), (sx * 0.33, -2.13, 0.6), 0.08, 0.08, P['light'], seg=16)
        M.box((sx * 0.33, -2.0, 0.74), (0.3, 0.05, 0.03), P['led'])
        M.box((sx * 0.55, 2.1, 0.8), (0.2, 0.06, 0.08), P['tail'])
    # --- Roll cage (black tubes), roof panel and light bar.
    r = 0.045
    hoop = [Vector((sx * 0.74, 0.55, 0.8)) for sx in (-1,)] + [Vector((-0.64, 0.5, 1.72)), Vector((0.64, 0.5, 1.72)), Vector((0.74, 0.55, 0.8))]
    tube_path(M, hoop, r, P['dark'])
    for sx in (-1, 1):
        tube_path(M, [Vector((sx * 0.72, -0.55, 1.0)), Vector((sx * 0.62, -0.18, 1.72)), Vector((sx * 0.64, 0.5, 1.72))], r, P['dark'])
        tube_path(M, [Vector((sx * 0.64, 0.5, 1.72)), Vector((sx * 0.6, 1.5, 1.0))], r, P['dark'])
        tube_path(M, [Vector((sx * 0.72, -0.55, 1.0)), Vector((sx * 0.74, 0.55, 0.8))], r, P['dark'])
    tube_path(M, [Vector((-0.62, -0.18, 1.72)), Vector((0.62, -0.18, 1.72))], r, P['dark'])
    if v['roof']:
        M.box((0, 0.16, 1.77), (1.22, 0.7, 0.05), P['paint'])
    if v['bar']:
        M.box((0, -0.16, 1.8), (1.1, 0.14, 0.12), P['dark'])
        for k in range(6):
            M.box((-0.45 + k * 0.18, -0.235, 1.8), (0.14, 0.02, 0.08), P['led'])
    if v['scoop']:
        M.box((0, 0.45, 1.86), (0.5, 0.5, 0.16), P['accent'])
        M.box((0, 0.2, 1.86), (0.42, 0.02, 0.1), P['dark'])
    if v.get('closed'):
        for sx in (-1, 1):
            M.face([Vector((sx * 0.73, -0.5, 0.85)), Vector((sx * 0.74, 0.5, 0.82)), Vector((sx * 0.66, 0.48, 1.35)), Vector((sx * 0.68, -0.22, 1.4))], P['paint'])
    # --- Rear wing on struts.
    for sx in (-1, 1) if v['wing'] else ():
        M.box((sx * 0.9, 1.95, 1.33), (0.04, 0.5, 0.5), P['paint'])
        M.cyl((sx * 0.35, 1.7, 0.95), (sx * 0.35, 1.9, 1.38), 0.03, 0.03, P['dark'], seg=6)
    wing = []
    for k in range(7 if v['wing'] else 0):
        x = -0.92 + k * 1.84 / 6
        wing.append([Vector((x, 1.72, 1.48)), Vector((x, 1.95, 1.53)), Vector((x, 2.18, 1.45)), Vector((x, 1.95, 1.42))])
    if wing:
        M.grid([[w[i] for w in wing] for i in range(4)] + [[wing[k][0] for k in range(7)]], P['accent'], closed_u=False)
    # --- Exhausts.
    for sx in (-1, 1):
        M.cyl((sx * 0.45, 1.7, 0.78), (sx * 0.5, 2.22, 0.86), 0.07, 0.08, P['chrome'], seg=12)
        M.cyl((sx * 0.5, 2.2, 0.86), (sx * 0.5, 2.24, 0.86), 0.06, 0.06, P['dark'], seg=12)
    # --- Suspension: A-arms and orange coilovers at each corner.
    for y in (WB_F, WB_R):
        for sx in (-1, 1):
            hubp = Vector((sx * (TRACK - 0.22), y, R_T))
            for dy in (-0.18, 0.18):
                M.cyl((sx * 0.4, y + dy, 0.38), hubp + Vector((0, 0, -0.06)), 0.028, 0.028, P['dark'], seg=6)
                M.cyl((sx * 0.42, y + dy, 0.72), hubp + Vector((0, 0, 0.12)), 0.024, 0.024, P['dark'], seg=6)
            top = Vector((sx * 0.5, y, 1.02))
            bot = hubp + Vector((-sx * 0.05, 0, 0.05))
            M.cyl(bot, top, 0.03, 0.03, P['chrome'], seg=8)
            helix(M, bot + (top - bot) * 0.12, bot + (top - bot) * 0.85, 0.075, 0.016, 6, P['spring'])
            # Fender arch over the wheel (accent).
            arch = []
            for k in range(13):
                a = math.radians(12 + 156 * k / 12)
                ri, ro = 0.535, 0.575
                xi, xo = TRACK - 0.2, TRACK + 0.23 - 0.05 * abs(math.cos(a))
                arch.append([Vector((sx * xi, y + math.cos(a) * ri, R_T + math.sin(a) * ri)),
                             Vector((sx * xo, y + math.cos(a) * ri, R_T + math.sin(a) * ri)),
                             Vector((sx * xo, y + math.cos(a) * ro, R_T + math.sin(a) * ro + 0.02)),
                             Vector((sx * xi, y + math.cos(a) * ro, R_T + math.sin(a) * ro + 0.02))])
            M.grid([[row[i] for row in arch] for i in range(4)] + [[row[0] for row in arch]], P['accent'], closed_u=False)
    # --- Cockpit: seat, dash, steering wheel, driver.
    M.box((0, 0.35, 0.65), (0.6, 0.15, 0.7), P['dark'])
    M.box((0, 0.15, 0.42), (0.6, 0.45, 0.1), P['dark'])
    M.box((0, -0.45, 0.95), (1.2, 0.2, 0.12), P['dark'])
    sw_c = Vector((0, -0.3, 1.02))
    for k in range(16):
        a0, a1 = math.tau * k / 16, math.tau * (k + 1) / 16
        p0 = sw_c + Vector((math.cos(a0) * 0.17, math.sin(a0) * 0.17 * 0.5, math.sin(a0) * 0.17 * 0.86))
        p1 = sw_c + Vector((math.cos(a1) * 0.17, math.sin(a1) * 0.17 * 0.5, math.sin(a1) * 0.17 * 0.86))
        M.cyl(p0, p1, 0.022, 0.022, P['dark'], seg=5, caps=False)
    # Driver in a race suit and helmet, hands on the wheel: a MakeHuman person when the data is there.
    helmet_c = Vector((0, 0.06, 1.46))
    if HUMAN:
        _, head = cockpit_driver({'suit': P['suit'], 'glove': P['glove']}, seat=(0, 0.17, 0.6),
                                 wheel_hands=((0.15, -0.3, 1.05), (-0.15, -0.3, 1.05)),
                                 pedals=((0.14, -0.78, 0.5), (-0.14, -0.78, 0.5)))
        helmet_c = head + Vector((0, 0.0, 0.03))
    else:
        M.cyl((0, 0.2, 0.55), (0, 0.1, 1.2), 0.22, 0.2, P['suit'], seg=12)
        M.sphere((0, 0.08, 1.24), 0.2, P['suit'], seg=12, rings=6, scale=(1.2, 0.9, 0.5))
    hk = 0.8 if HUMAN else 1.0   # a real-sized helmet on the MakeHuman driver
    M.sphere(helmet_c, 0.19 * hk, P['helmet'], seg=18, rings=12, scale=(0.95, 1.05, 1.0))
    M.sphere(helmet_c + Vector((0, -0.09, 0.0)) * hk, 0.165 * hk, P['visor'], seg=16, rings=10, scale=(0.9, 0.75, 0.55))
    M.box(helmet_c + Vector((0, 0.08, 0.18)) * hk, (0.08 * hk, 0.2 * hk, 0.04 * hk), P['accent'])
    for sx in (-1, 1) if not HUMAN else ():
        sh = Vector((sx * 0.22, 0.12, 1.18))
        el = Vector((sx * 0.27, -0.12, 0.98))
        hd = Vector((sx * 0.15, -0.3, 1.05))
        M.cyl(sh, el, 0.06, 0.055, P['suit'], seg=8)
        M.cyl(el, hd, 0.055, 0.05, P['suit'], seg=8)
        M.sphere(hd, 0.055, P['dark'], seg=8, rings=5)
        M.cyl((sx * 0.12, 0.05, 0.6), (sx * 0.14, -0.6, 0.62), 0.07, 0.06, P['suit'], seg=8)
    M.build(smooth_angle=38)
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
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{name}.glb')
    bpy.ops.object.select_all(action='SELECT')
    try:
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_vertex_color='NONE')
    except TypeError:
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
    faces = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == 'MESH')
    print(f'EXPORT {name}: {os.path.getsize(path) // 1024} KB, ~{faces} faces')
    if PREVIEW:
        render_preview(name)


def render_preview(name='buggy'):
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.lens = 55
    for shot, loc in ((f'{name}_front', (3.6, -5.2, 2.2)), (f'{name}_rear', (-3.8, 4.8, 2.4))):
        cam.location = loc
        cam.rotation_euler = (Vector((0, 0, 0.8)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = cam
        if 'sun' not in bpy.data.objects:
            sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
            sun.data.energy = 4.0
            sun.data.color = (1.0, 0.8, 0.6)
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
        sc.cycles.samples = 32
        sc.cycles.use_denoising = True
        sc.render.resolution_x, sc.render.resolution_y = 800, 520
        sc.view_settings.view_transform = 'AgX'
        sc.render.filepath = os.path.join(PREVIEW, f'{shot}.png')
        bpy.ops.render.render(write_still=True)


for nm, var in VARIANTS.items():
    build(nm, var)
