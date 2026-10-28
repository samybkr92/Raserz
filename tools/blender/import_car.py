"""Imported race cars: Sketchfab models (CC-BY, credited in public/models/cars/CREDITS.txt) turned into game cars.

Each source GLB (SKF_DIR/<uid>/model.glb, fetched by tools/fetch_sketchfab.py) is flattened, turned so it faces -Y,
scaled to LENGTH metres with the tyres on z=0, and given the same contract as buggy.py: wheels become four nodes
named wheel_front_left / wheel_front_right / wheel_back_left / wheel_back_right with their origin at the hub, and a
helmeted driver (driver.py) sits behind the steering wheel in materials suit / glove / helmet / visor / accent.

The car keeps its own textures. Its body material is renamed 'paint' and carries a custom property the game reads to
re-tint it per driver (src/gfx/kartView.ts): wbr_paint = 'all' tints the whole material by its luminance, 'key'
tints only texels near the key colour (decals, lights and trim keep their colours); wbr_ref is the average linear
colour of the paint texels, so the tint keeps the texture's light and dark detail.

Real cars (real_*) and motorbikes (bike_*) keep their factory colours (wbr_factory) unless a paint cosmetic says
otherwise; manufacturer logos, badges and number plates are removed, display scenery (ground discs, shadow planes,
signs) dropped, and wheels can be found automatically (wheels='auto': the round parts touching the ground at the four
corners, or front and back for a bike, plus everything inside them). Everything that isn't a wheel is joined into one
'body' mesh, so a car costs one draw call per material.

Usage: blender -b --python tools/blender/import_car.py -- OUT_DIR [PREVIEW_DIR] [names...]
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from bmeshkit import Mesh, material, reset  # noqa: E402
import human  # noqa: E402

HUMAN = os.path.isdir(human.DATA)
if HUMAN:
    from driver import cockpit_driver  # noqa: E402

SKF = os.environ.get('SKF_DIR', os.path.expanduser('~/skf'))
LENGTH = 4.0
# Object names that are never part of a game car: manufacturer marks, plates, display props.
LOGOS = ('logo', 'badge', 'emblem', 'ecusson', 'numberplate', 'number_plate', 'plaque', 'license', 'licence', 'np_stock')
SCENERY = ('icosphere', 'shadow', 'shade')
LIGHTS = ('light', 'lamp', 'feu', 'phare', 'faro', 'luz', 'head', 'tail', 'blinker', 'indicator')

# front: which way the source car faces. wheels/paint/drop/steer match object or material names (case-insensitive).
# steer: the steering wheel (the driver sits behind it); seat: driver offset from it when the default doesn't fit.
CARS = {
    'kit_scifi': dict(uid='085bd97876a64eacbc041299ac945e9c', front='-y', wheels=('rim', 'tyre'), paint=('main_body',),
                      mode='all', steer='steering wheel_steering wheel', tris=60000),
    'kit_cage': dict(uid='983dc960e4c34a2688456b3c31821cd9', front='-y', wheels=('1 ban', '10 rem'), paint=('id-7_mat', 'id-8_mat'),
                     mode='key', steer='2 stir', tris=40000),
    'kit_scrap': dict(uid='9aa226467cc44702a3e36bf9e87efbc4', front='-x', wheels=('circle.016', 'circle.017', 'circle.018', 'circle.020'),
                      paint=('material.009',), mode='key', sw=(0, -0.5, 1.1), tris=50000, tex=512),
    'kit_bug': dict(uid='34f1a7734d474b34a8291f613a581ccb', front='-y', wheels=('circle.00',), paint=('matmain',), mode='key', tris=30000),
    'kit_blade': dict(uid='8444b0a772624900a68049e270a01c29', front='-y', wheels=('plane_tire',), paint=('bladeair',), mode='key', tris=20000),
    'kit_cicada': dict(uid='135b16b4f77249d8ad13185270f94251', front='-x', wheels=('front_wheel', 'rear_wheel'), paint=('cicada_paint',), mode='all',
                       drop=('cicada_shadow',), steer='steering_wheel', tris=20000),
    # Real cars and bikes: factory colours, no logos (see the module docstring).
    'real_m3': dict(uid='e7d8be35e2f34b7f84e0543fff7fda27', front='-y', wheels=('tyre_', 'disk_'), paint=('=bodycolor',), mode='all',
                    glass=('tonedglass',), tris=50000),
    'real_m3s3': dict(uid='e7d8be35e2f34b7f84e0543fff7fda27', front='-y', wheels=('tyre_', 'disk_'), paint=('=bodycolor',), mode='all',
                      glass=('tonedglass',), tris=70000, stage3=True),
    'real_r34': dict(uid='ff8fb2251dfa4bb9979e7022c5a6666c', front='-y'),
    'real_lifted': dict(uid='67beae18c3d24be68f9c8f0ec382d8e3', front='+x'),
    'real_elise': dict(uid='75e9045ac1af4cdbb69318108c81edfd', front='+y', drop=('sol01', 'nana', 'shade')),
    'real_930': dict(uid='de1ffd344c41481892511f7fd332c136', front='-y'),
    'real_conquer': dict(uid='6c48c94be8974dc7a5932f697c0ba68f', front='+x'),
    'real_gclass': dict(uid='1a2a52b16cad4e618af347461817895c', front='-y', badge=(0.075, 0.03)),
    'real_king': dict(uid='2fc7c5a5c3814663a0a75cd03a9a0bcf', front='-y'),
    'real_rx7': dict(uid='d35ff630df614771b82e7b2f59035b1e', front='-y'),
    'real_impala': dict(uid='bce35ef0c10d41fdb3f7d8c4225144d2', front='-y'),
    'real_nsx': dict(uid='1cc15628a00a4739a6b6c01128927c8d', front='-y'),
    'real_veyron': dict(uid='0ee4c65face949efa4500deb17c79150', front='-y'),
    'real_terzo': dict(uid='109ee24f61fe4c9bac7e4853dacca608', front='-y', align=True, flat=True),
    'real_gt500': dict(uid='0eaa7a16796540f29461ddae05ecdeb3', front='-y', badge=(0.035, 0.08)),
    'real_centenario': dict(uid='f70732dbd53c4c9daef0b9904d51dd5a', front='-y', logos=('centenario',)),
    'real_300sl': dict(uid='505241c829c540a4921533000736904e', front='-y', badge=(0.075, 0.03)),
    'real_r8': dict(uid='e17e438f076f4427a58d93aa779edaed', front='-y'),
    'real_one1': dict(uid='8d253a7f43404113838d72c7fc9cfa94', front='-y'),
    'kit_toon': dict(uid='b029e415d99e431698c69786ee4cefaf', front='-y', wheels=('wheel.000', 'cube_coche'), paint=('coche',), mode='key',
                     tris=40000),
}

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/cars'
PREVIEW = argv[1] if len(argv) > 1 else None


def has(ob, pats):
    names = [ob.name.lower()] + [m.name.lower() for m in ob.data.materials if m]
    return any(p in n for p in pats for n in names)


def meshes():
    return [o for o in bpy.data.objects if o.type == 'MESH']


def tris_of(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def flatten():
    """Bake every transform into its mesh, drop empties and the hierarchy."""
    vl = bpy.context.view_layer
    vl.update()
    for o in meshes():
        if o.data.users > 1:
            o.data = o.data.copy()
        mw = o.matrix_world.copy()
        o.parent = None
        o.data.transform(mw)
        o.matrix_world = Matrix.Identity(4)
    for o in [o for o in bpy.data.objects if o.type != 'MESH']:
        bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)


def bounds(obs):
    lo = Vector((1e18,) * 3)
    hi = Vector((-1e18,) * 3)
    for o in obs:
        if not o.data.vertices:
            continue
        co = np.empty(len(o.data.vertices) * 3)
        o.data.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        lo = Vector(np.minimum(lo, co.min(0)))
        hi = Vector(np.maximum(hi, co.max(0)))
    return lo, hi


def transform_all(M):
    for o in meshes():
        o.data.transform(M)


def split_wheels(pats):
    """Join the wheel meshes, split them into loose parts and regroup those by quadrant into four hub-centred nodes."""
    wheel_obs = [o for o in meshes() if has(o, pats)]
    if not wheel_obs:
        raise RuntimeError('no wheel meshes')
    parts = []
    for o in wheel_obs:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.mesh.separate(type='LOOSE')
        parts += [p for p in bpy.context.selected_objects]
    info = []
    for p in parts:
        lo, hi = bounds([p])
        info.append((p, (lo + hi) / 2, len(p.data.vertices)))
    ys = [c.y for _, c, _ in info]
    mid_y = (min(ys) + max(ys)) / 2
    groups = {}
    for p, c, _ in info:
        key = ('front' if c.y < mid_y else 'back', 'left' if c.x < 0 else 'right')
        groups.setdefault(key, []).append(p)
    if len(groups) != 4:
        raise RuntimeError(f'wheel quadrants: {list(groups)}')
    out = []
    for (fb, lr), ps in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for p in ps:
            p.select_set(True)
        bpy.context.view_layer.objects.active = ps[0]
        if len(ps) > 1:
            bpy.ops.object.join()
        w = bpy.context.view_layer.objects.active
        w.name = f'wheel_{fb}_{lr}'
        w.data.name = f'hub_{fb}_{lr}'  # mesh names must not start with 'wheel' (the game spins those nodes)
        lo, hi = bounds([w])
        hub = (lo + hi) / 2
        w.data.transform(Matrix.Translation(-hub))
        w.location = hub
        out.append(w)
    return out


def drop_objects(pats, materials=True):
    for o in list(meshes()):
        names = [o.name.lower()] + ([m.name.lower() for m in o.data.materials if m] if materials else [])
        if any(p in n for p in pats for n in names):
            bpy.data.objects.remove(o)


def drop_flat():
    """Display scenery lying on the ground: flat meshes at the very bottom of the scene (floor discs, signs)."""
    lo, hi = bounds(meshes())
    size = max(hi - lo)
    for o in list(meshes()):
        a, b = bounds([o])
        if b.z - a.z < 0.004 * size and a.z < lo.z + 0.01 * size and max(b.x - a.x, b.y - a.y) > 0.3 * size:
            bpy.data.objects.remove(o)


def pca_align():
    """Turn the car so its long axis lies along Y (some sources sit at an angle in their scene)."""
    pts = []
    for o in meshes():
        co = np.empty(len(o.data.vertices) * 3)
        o.data.vertices.foreach_get('co', co)
        pts.append(co.reshape(-1, 3)[:, :2])
    xy = np.concatenate(pts)
    xy = xy - xy.mean(0)
    w, v = np.linalg.eigh(np.cov(xy.T))
    ax = v[:, np.argmax(w)]
    ang = math.atan2(ax[1], ax[0])
    transform_all(Matrix.Rotation(math.pi / 2 - ang, 4, 'Z'))
    print(f'  aligned by {math.degrees(math.pi / 2 - ang):.1f} deg')


def _islands(ob, q):
    """Connected parts of a mesh (faces sharing a vertex position): (face label array, labels, lo, hi)."""
    me = ob.data
    nf, nl, nv = len(me.polygons), len(me.loops), len(me.vertices)
    loop_v = np.empty(nl, np.int64)
    me.loops.foreach_get('vertex_index', loop_v)
    co = np.empty(nv * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    _, pid = np.unique(np.round(co / q).astype(np.int64), axis=0, return_inverse=True)
    pid = pid.reshape(-1)
    starts = np.empty(nf, np.int64)
    me.polygons.foreach_get('loop_start', starts)
    totals = np.empty(nf, np.int64)
    me.polygons.foreach_get('loop_total', totals)
    lp = pid[loop_v]
    # Edges between consecutive corners of each face, then label propagation with pointer jumping.
    nxt = np.arange(nl) + 1
    nxt[starts + totals - 1] = starts
    a, b = lp, lp[nxt]
    lab = np.arange(pid.max() + 1)
    while True:
        m = np.minimum(lab[a], lab[b])
        new = lab.copy()
        np.minimum.at(new, a, m)
        np.minimum.at(new, b, m)
        new = new[new]
        if np.array_equal(new, lab):
            break
        lab = new
    lab_loop = lab[lp]
    face_lab = lab_loop[starts]
    order = np.argsort(lab_loop, kind='stable')
    sl = lab_loop[order]
    pts = co[loop_v[order]]
    cut = np.flatnonzero(np.r_[True, sl[1:] != sl[:-1]])
    return face_lab, sl[cut], np.minimum.reduceat(pts, cut), np.maximum.reduceat(pts, cut)


def _delete_faces(me, mask):
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(mask)], context='FACES')
    bm.to_mesh(me)
    bm.free()


def _extract(groups):
    """groups: {name: [(object, face mask)]} -> new objects holding those faces (removed from their sources).
    Each source is cut once, from an untouched copy, so the masks' face indices stay valid."""
    by_ob = {}
    for key, lst in groups.items():
        for ob, mask in lst:
            by_ob.setdefault(ob.name, (ob, []))[1].append((key, mask))
    pieces = {}
    for ob, lst in by_ob.values():
        src = ob.data.copy()
        taken = np.zeros(len(src.polygons), bool)
        for key, mask in lst:
            dup = bpy.data.objects.new(f'{key}_part', src.copy())
            bpy.context.scene.collection.objects.link(dup)
            _delete_faces(dup.data, ~mask)
            pieces.setdefault(key, []).append(dup)
            taken |= mask
        _delete_faces(ob.data, taken)
        bpy.data.meshes.remove(src)
    out = {}
    for key, objs in pieces.items():
        bpy.ops.object.select_all(action='DESELECT')
        for pc in objs:
            pc.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        out[key] = bpy.context.view_layer.objects.active
    return out


def auto_wheels(bike=False):
    """Find the wheels: round parts (side profile as tall as long, thin across) touching the ground at the four
    corners (front and back for a bike), plus every part that sits inside one of them (rims, discs, hubs)."""
    lo, hi = bounds(meshes())
    L, W, ground = hi.y - lo.y, hi.x - lo.x, lo.z
    info = []
    for ob in meshes():
        if not ob.data.polygons:
            continue
        fl, labs, a, b = _islands(ob, L * 2e-5)
        for i, lab in enumerate(labs):
            info.append((ob, fl, lab, Vector(a[i]), Vector(b[i])))
    tyres = {}
    mid = (lo.y + hi.y) / 2
    for ob, fl, lab, a, b in info:
        d = b - a
        c = (a + b) / 2
        if not (0.07 * L < d.z < 0.34 * L and abs(d.y - d.z) < 0.15 * d.z and d.x < 0.95 * d.z and a.z < ground + 0.1 * d.z):
            continue
        if bike:
            if abs(c.x) > 0.3 * W:
                continue
            key = 'front' if c.y < mid else 'back'
        else:
            if abs(c.x) < 0.12 * W:
                continue
            key = f"{'front' if c.y < mid else 'back'}_{'left' if c.x < 0 else 'right'}"
        if key not in tyres or d.z * d.x > (tyres[key][1] - tyres[key][0]).z * (tyres[key][1] - tyres[key][0]).x:
            tyres[key] = (a, b)
    need = 2 if bike else 4
    if len(tyres) != need:
        raise RuntimeError(f'auto wheels found {sorted(tyres)}')
    groups = {}
    for ob, fl, lab, a, b in info:
        c, d = (a + b) / 2, b - a
        for key, (ta, tb) in tyres.items():
            tc, td = (ta + tb) / 2, tb - ta
            r = td.z / 2
            if (abs(c.y - tc.y) < r * 0.95 and abs(c.z - tc.z) < r * 0.95 and abs(c.x - tc.x) < td.x / 2 + 0.02 * L
                    and d.y <= td.z * 1.04 and d.z <= td.z * 1.04 and d.x <= td.x * 1.6 + 0.01 * L):
                groups.setdefault(key, {}).setdefault(ob.name, (ob, fl, []))[2].append(lab)
                break
    parts = {k: [(ob, np.isin(fl, labs)) for ob, fl, labs in v.values()] for k, v in groups.items()}
    wheels = []
    for key, w in _extract(parts).items():
        w.name = f'wheel_{key}'
        w.data.name = f'hub_{key}'  # mesh names must not start with 'wheel' (the game spins those nodes)
        a, b = bounds([w])
        hub = (a + b) / 2
        w.data.transform(Matrix.Translation(-hub))
        w.location = hub
        wheels.append(w)
    for o in [o for o in meshes() if not o.data.polygons]:
        bpy.data.objects.remove(o)
    return wheels


def debadge(body, size=0.035, width=0.03):
    """Remove manufacturer emblems: small separate parts on the car's centre line at the nose or tail (grille
    badges, bonnet crests, boot lettering). Painted-on logos are left to the source's texture."""
    lo, hi = bounds([body])
    L = hi.y - lo.y
    fl, labs, a, b = _islands(body, L * 2e-5)
    gone = []
    for i, lab in enumerate(labs):
        A, B = Vector(a[i]), Vector(b[i])
        c, d = (A + B) / 2, B - A
        if max(d) < size * L and abs(c.x) < width * L and (c.y < lo.y + 0.18 * L or c.y > hi.y - 0.18 * L) and c.z > 0.05 * L:
            gone.append(lab)
    if gone:
        _delete_faces(body.data, np.isin(fl, gone))
    print(f'  debadged {len(gone)} parts')


def stage3(body):
    """The boss's tuned M3 (stage 3): one headlight lit, the other dark (smoked lens, no bulb), a vented
    bonnet, carbon front lip and GT wing, lower stance. Satin black paint comes from the game (CarDef.finish)."""
    me = body.data
    lo, hi = bounds([body])
    L = hi.y - lo.y
    lights = {i for i, m in enumerate(me.materials) if m and 'light' in m.name.lower()}
    lit = material('headlight_on', 0xffffff, 0.1, emit=0xf4f8ff, strength=8.0)
    dark = material('headlight_off', 0x050607, 0.12)
    me.materials.append(lit)
    me.materials.append(dark)
    i_lit, i_dark = len(me.materials) - 2, len(me.materials) - 1
    for p in me.polygons:
        if p.material_index in lights and p.center.y < lo.y + 0.12 * L:
            p.material_index = i_dark if p.center.x < 0 else i_lit
    carbon = material('carbon', 0x1b1c20, 0.32, 0.25)
    vent = material('vent', 0x060607, 0.7)
    m = Mesh('stage3')

    def top_at(x, y, r=0.08):
        zs = [p.center.z for p in me.polygons if abs(p.center.x - x) < r and abs(p.center.y - y) < r and p.normal.z > 0.5]
        return max(zs) if zs else None

    # Two louvred vents on the bonnet, following its slope.
    for sx in (-1, 1):
        y0, y1 = lo.y + 0.17 * L, lo.y + 0.26 * L
        z0, z1 = top_at(sx * 0.2, y0), top_at(sx * 0.2, y1)
        if z0 is None or z1 is None:
            continue
        for k in range(4):
            t = (k + 0.5) / 4
            y, z = y0 + (y1 - y0) * t, z0 + (z1 - z0) * t
            ang = math.atan2(z1 - z0, y1 - y0)
            m.box((sx * 0.2, y, z + 0.006), (0.2, 0.05, 0.012), vent, rot=Matrix.Rotation(ang, 3, 'X'))
    # Carbon GT wing on two stands on the boot lid, and a carbon lip under the nose.
    rear = [p.center for p in me.polygons if hi.y - 0.1 * L < p.center.y < hi.y - 0.03 * L and abs(p.center.x) < 0.3]
    deck = max(v.z for v in rear) if rear else hi.z * 0.65
    wy = hi.y - 0.09 * L
    for sx in (-1, 1):
        m.box((sx * 0.42, wy, deck + 0.08), (0.03, 0.14, 0.17), carbon)
        m.box((sx * 0.74, wy, deck + 0.19), (0.02, 0.28, 0.14), carbon)
    m.box((0, wy, deck + 0.17), (1.5, 0.28, 0.025), carbon, rot=Matrix.Rotation(math.radians(-8), 3, 'X'))
    m.box((0, lo.y + 0.12, 0.09), ((hi.x - lo.x) * 0.86, 0.16, 0.02), carbon)
    ob = m.build(smooth_angle=30)
    # Lower stance: body and kit sit 3 cm closer to the road.
    for o in (body, ob):
        o.data.transform(Matrix.Translation((0, 0, -0.03)))
    print('  stage 3 kit: one headlight lit, vented bonnet, wing, lip')


def join_body(wheels):
    rest = [o for o in meshes() if o not in wheels]
    bpy.ops.object.select_all(action='DESELECT')
    for o in rest:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rest[0]
    if len(rest) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = body.data.name = 'body'
    return body


def _is_glass(m):
    """See-through (uniform alpha below 1, or named so) and not a light cover. Many sources flag every material as
    blended, so the blend mode alone says nothing."""
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.use_nodes else None
    see_through = b is not None and not b.inputs['Alpha'].is_linked and b.inputs['Alpha'].default_value < 0.98
    n = m.name.lower()
    return (see_through or any(k in n for k in ('glass', 'window', 'verre', 'vitre', 'vidr', 'crist'))) and not any(k in n for k in LIGHTS)


def auto_paint(body):
    """The paint is the material covering most of the car's upper surfaces (not glass, not trim lights)."""
    me = body.data
    lo, hi = bounds([body])
    area = {}
    for p in me.polygons:
        if p.center.z < lo.z + 0.4 * (hi.z - lo.z) or p.normal.z < -0.3:
            continue
        m = me.materials[p.material_index]
        if m is None or _is_glass(m):
            continue
        area[m.name] = area.get(m.name, 0) + p.area
    name = max(area, key=area.get)
    m = bpy.data.materials[name]
    return ('=' + name.lower(),), ('key' if _base_image(m) else 'all')


def decimate(budget):
    total = sum(tris_of(o) for o in meshes())
    if total <= budget:
        return total
    ratio = budget / total
    for o in meshes():
        if tris_of(o) < 300:
            continue
        md = o.modifiers.new('dec', 'DECIMATE')
        md.ratio = max(ratio, 0.08)
        bpy.ops.object.select_all(action='DESELECT')
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='dec')
    return sum(tris_of(o) for o in meshes())


def _base_image(m):
    if not m.use_nodes:
        return None
    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if b is None or not b.inputs['Base Color'].is_linked:
        return None
    n = b.inputs['Base Color'].links[0].from_node
    while n.type != 'TEX_IMAGE' and n.inputs and any(i.is_linked for i in n.inputs):
        n = next(i for i in n.inputs if i.is_linked).links[0].from_node
    return n.image if n.type == 'TEX_IMAGE' else None


def _texels(m):
    """Linear RGB of the base-colour texels the material's faces actually use (sampled at triangle centres)."""
    img = _base_image(m)
    if img is None:
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        return np.array([b.inputs['Base Color'].default_value[:3]])
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[..., :3]
    if img.colorspace_settings.name == 'sRGB':
        px = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
    out = []
    for o in meshes():
        if m.name not in [x.name for x in o.data.materials if x]:
            continue
        slot = [x.name if x else '' for x in o.data.materials].index(m.name)
        uvl = o.data.uv_layers.active
        if uvl is None:
            continue
        uv = np.empty(len(uvl.data) * 2)
        uvl.data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        for p in o.data.polygons:
            if p.material_index != slot:
                continue
            c = uv[p.loop_start:p.loop_start + p.loop_total].mean(0)
            x = int((c[0] % 1.0) * (w - 1))
            y = int((c[1] % 1.0) * (h - 1))
            out.append(px[y, x])
    return np.array(out) if out else px.reshape(-1, 3)[::97]


def mark_paint(pats, mode, factory=False):
    """Rename the body material(s) to paint and store how the game should tint them. factory: keep the car's own
    colour unless the player paints it (wbr_factory: that colour, sRGB)."""
    found = []
    for m in list(bpy.data.materials):
        n = m.name.lower()
        if any(n == p[1:] if p.startswith('=') else p in n for p in pats):
            found.append(m)
    if not found:
        raise RuntimeError('no paint material')
    for k, m in enumerate(found):
        tex = _texels(m)
        if mode == 'key':
            # Dominant saturated hue: the paint, not the black trim or white decals.
            mx, mn = tex.max(1), tex.min(1)
            sat = (mx - mn) / np.maximum(mx, 1e-4)
            hue = np.arctan2(np.sqrt(3) * (tex[:, 1] - tex[:, 2]), 2 * tex[:, 0] - tex[:, 1] - tex[:, 2])
            ok = (sat > 0.2) & (mx > 0.02)
            if ok.sum() < 20:
                ok = np.ones(len(tex), bool)
            bins = ((hue[ok] + np.pi) / (2 * np.pi) * 24).astype(int) % 24
            best = np.bincount(bins, minlength=24).argmax()
            sel = tex[ok][bins == best]
            ref = np.median(sel, 0)
        else:
            ref = tex.mean(0)
        m.name = 'paint' if k == 0 else f'paint_{k}'
        m['wbr_paint'] = mode
        m['wbr_ref'] = [round(float(x), 4) for x in ref]
        if factory:
            srgb = [min(255, int(round(255 * (12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055)))) for c in ref]
            m['wbr_factory'] = srgb[0] << 16 | srgb[1] << 8 | srgb[2]
        print(f'  paint {m.name}: {mode} ref={list(m["wbr_ref"])} from {len(tex)} texels')


def dark_glass(pats):
    """Opaque, dark, glossy windows: the cars have no interior to show through. pats='auto': every see-through
    material that isn't a light cover."""
    for m in bpy.data.materials:
        if not m.use_nodes or not (_is_glass(m) if pats == 'auto' else any(p in m.name.lower() for p in pats)):
            continue
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b is None:
            continue
        for inp in ('Base Color', 'Alpha', 'Roughness', 'Metallic'):
            for lk in list(b.inputs[inp].links):
                m.node_tree.links.remove(lk)
        b.inputs['Base Color'].default_value = (0.012, 0.014, 0.018, 1)
        b.inputs['Alpha'].default_value = 1.0
        b.inputs['Roughness'].default_value = 0.04
        b.inputs['Metallic'].default_value = 0.0
        m.blend_method = 'OPAQUE'
        m.name = 'glass'


def shrink_images(limit=1024):
    for img in list(bpy.data.images):
        if img.size[0] > limit or img.size[1] > limit:
            s = limit / max(img.size)
            img.scale(max(1, int(img.size[0] * s)), max(1, int(img.size[1] * s)))
        # Blender's WebP writer can't encode greyscale images: copy them to RGB.
        if img.depth not in (24, 32) and img.size[0] > 0:
            rgb = bpy.data.images.new(img.name + '_rgb', img.size[0], img.size[1], alpha=False)
            rgb.colorspace_settings.name = img.colorspace_settings.name
            px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            rgb.pixels.foreach_set(px)
            rgb.pack()
            img.user_remap(rgb)
            bpy.data.images.remove(img)


def helmet(c, P):
    hk = 0.9
    helm = Mesh('helmet')
    helm.sphere(c, 0.19 * hk, P['helmet'], seg=32, rings=20, scale=(0.95, 1.08, 1.0))
    helm.sphere(c + Vector((0, -0.095, 0.01)) * hk, 0.165 * hk, P['visor'], seg=28, rings=16, scale=(0.92, 0.78, 0.55))
    helm.box(c + Vector((0, 0.08, 0.18)) * hk, (0.08 * hk, 0.22 * hk, 0.04 * hk), P['accent'])
    helm.cyl(c + Vector((0, 0.01, -0.17)) * hk, c + Vector((0, 0.02, -0.24)) * hk, 0.1 * hk, 0.11 * hk, P['dark'], seg=24)
    ob = helm.build(smooth_angle=60)
    return ob


def seat_driver(steer_pats, seat_off, sw=None):
    """A helmeted driver behind the steering wheel (same pose rules as the buggy's: buggy.py). sw: the wheel's
    position when the model has no separate steering-wheel object."""
    if sw is None:
        sw_obs = [o for o in meshes() if has(o, steer_pats) and not o.name.startswith('wheel_')]
        if not sw_obs:
            raise RuntimeError('no steering wheel')
        lo, hi = bounds(sw_obs)
        sw = (lo + hi) / 2
    sw = Vector(sw)
    P = dict(suit=material('suit', 0xd83a2a, 0.55), glove=material('glove', 0x1a1a1e, 0.7),
             helmet=material('helmet', 0xff8a1f, 0.2), visor=material('visor', 0x101820, 0.05, 0.6),
             accent=material('accent', 0xffffff, 0.3), dark=material('dark', 0x16171b, 0.5))
    off = Vector(seat_off)
    seat = sw + Vector((0, 0.47, -0.42)) + off
    if HUMAN:
        _, head = cockpit_driver({'suit': P['suit'], 'glove': P['glove']}, seat=tuple(seat),
                                 wheel_hands=(tuple(sw + Vector((0.15, 0, 0.03))), tuple(sw + Vector((-0.15, 0, 0.03)))),
                                 pedals=(tuple(sw + Vector((0.14, -0.48, -0.52)) + off), tuple(sw + Vector((-0.14, -0.48, -0.52)) + off)))
        c = head + Vector((0, 0, 0.03))
    else:
        c = seat + Vector((0, -0.11, 0.86))
    helmet(c, P)


def build(name, cfg):
    real = not name.startswith('kit_')
    bike = cfg.get('bike', False)
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SKF, cfg['uid'], 'model.glb'))
    flatten()
    drop_objects(cfg.get('drop', ()))
    if real:
        drop_objects(SCENERY, materials=False)
        drop_objects(LOGOS + tuple(cfg.get('logos', ())))
    if cfg.get('flat'):
        drop_flat()
    if cfg.get('align'):
        pca_align()
    turn = {'-y': 0, '+y': 180, '-x': 90, '+x': -90}[cfg['front']]
    transform_all(Matrix.Rotation(math.radians(turn), 4, 'Z'))
    lo, hi = bounds(meshes())
    transform_all(Matrix.Translation(-Vector(((lo.x + hi.x) / 2, 0, 0))))
    s = (2.2 if bike else LENGTH) / (hi.y - lo.y)
    transform_all(Matrix.Scale(s, 4))
    wheels = auto_wheels(bike) if cfg.get('wheels', 'auto') == 'auto' else split_wheels(cfg['wheels'])
    # Centre on the wheelbase, tyres on the ground.
    hubs = [w.location for w in wheels]
    radius = max((bounds([w])[1].z - bounds([w])[0].z) / 2 for w in wheels)
    ground = min(h.z for h in hubs) - radius
    centre = Vector((0, (min(h.y for h in hubs) + max(h.y for h in hubs)) / 2, ground))
    for o in meshes():
        if o in wheels:
            o.location -= centre
        else:
            o.data.transform(Matrix.Translation(-centre))
    # Anything hanging below the tyres would lift the car off the road in game (it grounds on the bounding box).
    for o in meshes():
        if o in wheels:
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        low = [v for v in bm.verts if v.co.z < -0.02]
        if low:
            bmesh.ops.delete(bm, geom=low, context='VERTS')
            bm.to_mesh(o.data)
        bm.free()
    for o in [o for o in meshes() if not o.data.vertices]:
        bpy.data.objects.remove(o)
    body = join_body(wheels) if real else None
    if body and not cfg.get('keep_badges'):
        debadge(body, *cfg.get('badge', (0.035, 0.03)))
    if cfg.get('stage3'):
        stage3(body)
    pats, mode = (cfg['paint'], cfg['mode']) if cfg.get('paint') else auto_paint(body)
    mark_paint(pats, mode, factory=real)
    glass = cfg.get('glass', 'auto' if real else None)
    if glass:
        dark_glass(glass)
    n = decimate(cfg.get('tris', 50000 if real else 60000))
    if cfg.get('steer') or cfg.get('sw'):
        seat_driver((cfg.get('steer'),), cfg.get('seat', (0, 0, 0)), cfg.get('sw'))
    shrink_images(cfg.get('tex', 1024))
    lo, hi = bounds(meshes())
    print(f'{name}: size {tuple(round(x, 2) for x in hi - lo)} wheel r={radius:.2f} tris={n}')
    return wheels


def export(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{name}.glb')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_extras=True, export_image_format='WEBP', export_image_quality=85, export_animations=False,
                              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
    tris = sum(tris_of(o) for o in meshes())
    print(f'EXPORT {name}: {os.path.getsize(path) // 1024} KB, ~{tris} tris')


def render_preview(name):
    sc = bpy.context.scene
    tint = os.environ.get('PREVIEW_PAINT')  # e.g. 111214: preview the car in the colour the game gives it
    if tint and 'paint' in bpy.data.materials:
        b = next(n for n in bpy.data.materials['paint'].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        c = int(tint, 16)
        b.inputs['Base Color'].default_value = (*[((c >> k & 255) / 255) ** 2.2 for k in (16, 8, 0)], 1)
        b.inputs['Roughness'].default_value = 0.5
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.lens = 50
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(-40))
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.5, 0.5, 0.55, 1)
    sc.world = w
    bpy.ops.mesh.primitive_plane_add(size=40)
    bpy.context.active_object.data.materials.append(material('ground', 0x3a3c42, 0.4))
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 800, 480
    sc.view_settings.view_transform = 'AgX'
    for shot, loc, look in (('front', (3.6, -5.6, 2.2), (0, -0.2, 0.6)), ('side', (-7.5, 0.3, 1.4), (0, 0, 0.6)),
                            ('nose', (0.6, -4.2, 1.0), (0, -1.6, 0.6))):
        cam.location = loc
        cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = cam
        sc.render.filepath = os.path.join(PREVIEW, f'{name}_{shot}.png')
        bpy.ops.render.render(write_still=True)


for nm in (argv[2:] if len(argv) > 2 else list(CARS)):
    try:
        build(nm, CARS[nm])
        export(nm)
        if PREVIEW:
            render_preview(nm)
    except Exception as e:  # keep going: one bad source shouldn't stop the batch
        print(f'FAILED {nm}: {e!r}')
