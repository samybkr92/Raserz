"""Imported race cars: Sketchfab models (CC-BY, credited in public/models/cars/CREDITS.txt) turned into game cars.

Each source GLB (SKF_DIR/<uid>/model.glb, fetched by tools/fetch_sketchfab.py) is flattened, turned so it faces -Y,
scaled to LENGTH metres with the tyres on z=0, and given the same contract as buggy.py: wheels become four nodes
named wheel_front_left / wheel_front_right / wheel_back_left / wheel_back_right with their origin at the hub, and a
helmeted driver (driver.py) sits behind the steering wheel in materials suit / glove / helmet / visor / accent.

The car keeps its own textures. Its body material is renamed 'paint' and carries a custom property the game reads to
re-tint it per driver (src/gfx/kartView.ts): wbr_paint = 'all' tints the whole material by its luminance, 'key'
tints only texels near the key colour (decals, lights and trim keep their colours); wbr_ref is the average linear
colour of the paint texels, so the tint keeps the texture's light and dark detail.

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
    # Real cars (no manufacturer logos on the models; no interior, so the glass is dark).
    'real_m3': dict(uid='e7d8be35e2f34b7f84e0543fff7fda27', front='-y', wheels=('tyre_', 'disk_'), paint=('=bodycolor',), mode='all',
                    glass=('tonedglass',), tris=110000),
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


def mark_paint(pats, mode):
    """Rename the body material(s) to paint and store how the game should tint them."""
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
        print(f'  paint {m.name}: {mode} ref={list(m["wbr_ref"])} from {len(tex)} texels')


def dark_glass(pats):
    """Opaque, dark, glossy windows: the cars have no interior to show through."""
    for m in bpy.data.materials:
        if not any(p in m.name.lower() for p in pats) or not m.use_nodes:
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
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SKF, cfg['uid'], 'model.glb'))
    flatten()
    for o in [o for o in meshes() if has(o, cfg.get('drop', ()))]:
        bpy.data.objects.remove(o)
    turn = {'-y': 0, '+y': 180, '-x': 90, '+x': -90}[cfg['front']]
    transform_all(Matrix.Rotation(math.radians(turn), 4, 'Z'))
    lo, hi = bounds(meshes())
    s = LENGTH / (hi.y - lo.y)
    transform_all(Matrix.Scale(s, 4))
    wheels = split_wheels(cfg['wheels'])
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
    mark_paint(cfg['paint'], cfg['mode'])
    if cfg.get('glass'):
        dark_glass(cfg['glass'])
    n = decimate(cfg['tris'])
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
                              export_extras=True, export_image_format='WEBP', export_image_quality=85, export_animations=False)
    tris = sum(tris_of(o) for o in meshes())
    print(f'EXPORT {name}: {os.path.getsize(path) // 1024} KB, ~{tris} tris')


def render_preview(name):
    sc = bpy.context.scene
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
    for shot, loc, look in (('front', (3.6, -5.6, 2.2), (0, -0.2, 0.6)), ('side', (-7.5, 0.3, 1.4), (0, 0, 0.6))):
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
