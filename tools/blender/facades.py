"""Facade kit per city, modelled in Blender and rendered into texture atlases.

Each atlas tile is one bay (3.4 m) × one storey of a real facade module (window with shutters,
balcony, arcade, shopfront...), rendered orthographically in Cycles under soft sky light so the
texture carries real ambient occlusion. Three passes per city:
  <city>_facade.webp  colour (albedo × AO)
  <city>_lit.webp     glow of lit windows and shops (emissive map, for dusk and night)
  <city>_rough.webp   gloss (glass is shiny, plaster is matte)

Usage: blender -b --python tools/blender/facades.py -- OUT_DIR city [city...]
Atlas layout (8 × 4 tiles, 256 px each) is documented in FACADE_TILES (shared with city.py).
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from kit import FACADE_TILES, STYLES, TILE_PX, ATLAS_COLS, ATLAS_ROWS, BAY, STOREY, GROUND  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, CITIES = argv[0], argv[1:]


def lin(hexv):
    out = []
    for k in (16, 8, 0):
        c = ((hexv >> k) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


MATS = {}


def mat(name, color, rough=0.7, metal=0.0, emit=None, noise=0.0):
    """Principled material; `noise` adds plaster blotches; emission is kept for the lit pass."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if noise > 0:
        tex = nt.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = 6.0
        tex.inputs['Detail'].default_value = 8.0
        ramp = nt.nodes.new('ShaderNodeMixRGB')
        ramp.blend_type = 'MULTIPLY'
        ramp.inputs['Fac'].default_value = noise
        ramp.inputs['Color1'].default_value = lin(color)
        nt.links.new(tex.outputs['Color'], ramp.inputs['Color2'])
        nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    MATS[name] = dict(mat=m, color=color, rough=rough, emit=emit)
    return m


def box(c, s, m, name='b'):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c)
    o = bpy.context.active_object
    o.scale = s
    o.data.materials.append(m)
    o.name = name
    return o


def cylinder(c, r, h, m, axis='Z', verts=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=c)
    o = bpy.context.active_object
    if axis == 'X':
        o.rotation_euler = (0, math.pi / 2, 0)
    o.data.materials.append(m)
    return o


def clear():
    for o in list(bpy.data.objects):
        if o.type in ('MESH', 'CURVE'):
            bpy.data.objects.remove(o, do_unlink=True)


# ---------------------------------------------------------------- modules (front face at y = 0, facing -Y)
def wall_with_hole(w, h, hx0, hx1, hy0, hy1, m, depth=0.3):
    """Wall slab with a rectangular opening, plus the opening's reveals."""
    t = 0.4
    if hx0 > 0:
        box((hx0 / 2, t / 2, h / 2), (hx0, t, h), m)
    if hx1 < w:
        box(((hx1 + w) / 2, t / 2, h / 2), (w - hx1, t, h), m)
    if hy0 > 0:
        box(((hx0 + hx1) / 2, t / 2, hy0 / 2), (hx1 - hx0, t, hy0), m)
    if hy1 < h:
        box(((hx0 + hx1) / 2, t / 2, (hy1 + h) / 2), (hx1 - hx0, t, h - hy1), m)


def arch_wall(w, h, ax0, ax1, spring, m, depth=0.5):
    """Wall with a round-headed arch opening (arcade bay)."""
    t = depth
    box((ax0 / 2, t / 2, h / 2), (ax0, t, h), m)
    box(((ax1 + w) / 2, t / 2, h / 2), (w - ax1, t, h), m)
    r = (ax1 - ax0) / 2
    cx = (ax0 + ax1) / 2
    n = 12
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
        x0, x1 = cx + math.cos(a0) * r, cx + math.cos(a1) * r
        z0, z1 = spring + math.sin(a0) * r, spring + math.sin(a1) * r
        xm, zm = (x0 + x1) / 2, max(z0, z1)
        box((xm, t / 2, (zm + h) / 2), (abs(x1 - x0) + 0.02, t, h - zm + 0.02), m)


def window(x0, x1, y0, y1, k, shutters, balcony, style, lit):
    w = style
    frame = MATS['frame']['mat']
    glass = MATS['glass_lit' if lit else 'glass']['mat']
    cx = (x0 + x1) / 2
    # Glass with mullion and transom, set back in the opening.
    box((cx, 0.3, (y0 + y1) / 2), (x1 - x0, 0.04, y1 - y0), glass)
    box((cx, 0.26, (y0 + y1) / 2), (0.06, 0.06, y1 - y0), frame)
    box((cx, 0.26, y1 - 0.5), (x1 - x0, 0.06, 0.06), frame)
    for x in (x0 + 0.04, x1 - 0.04):
        box((x, 0.2, (y0 + y1) / 2), (0.08, 0.2, y1 - y0), frame)
    # Sill and moulded lintel.
    box((cx, -0.06, y0 - 0.05), (x1 - x0 + 0.3, 0.2, 0.1), MATS['trim']['mat'])
    box((cx, -0.04, y1 + 0.12), (x1 - x0 + 0.36, 0.14, 0.24), MATS['trim']['mat'])
    if shutters:
        sh = MATS['shutter']['mat']
        sw = (x1 - x0) / 2 + 0.02
        for side in (-1, 1):
            sx = (x0 - sw / 2 - 0.04) if side < 0 else (x1 + sw / 2 + 0.04)
            box((sx, -0.03, (y0 + y1) / 2), (sw, 0.05, y1 - y0), sh)
            for j in range(int((y1 - y0) / 0.11)):
                box((sx, -0.07, y0 + 0.08 + j * 0.11), (sw - 0.08, 0.03, 0.05), sh)
    if balcony:
        iron = MATS['iron']['mat']
        bw = x1 - x0 + (1.6 if shutters else 0.6)
        box((cx, -0.3, y0 - 0.06), (bw, 0.62, 0.12), MATS['trim']['mat'])
        for q in range(2):
            box((cx, -0.58, y0 + 0.5 + q * 0.45), (bw, 0.04, 0.04), iron)
        n = int(bw / 0.12)
        for i in range(n + 1):
            box((cx - bw / 2 + i * bw / n, -0.58, y0 + 0.47), (0.025, 0.025, 0.95), iron)
        for side in (-1, 1):
            box((cx + side * bw / 2, -0.32, y0 + 0.5), (0.04, 0.55, 0.04), iron)


def module(kind, style, lit):
    """Build one bay × storey module at the origin (x 0..BAY, z 0..height)."""
    clear()
    wallm = MATS['wall']['mat']
    if kind in ('window', 'window_balcony', 'window_closed', 'window_small', 'window_top'):
        h = STOREY
        hx0, hx1 = BAY / 2 - 0.62, BAY / 2 + 0.62
        if kind == 'window_small':
            hx0, hx1 = BAY / 2 - 0.45, BAY / 2 + 0.45
        y0, y1 = 0.75, 2.75 if kind != 'window_small' else 2.2
        wall_with_hole(BAY, h, hx0, hx1, y0, y1, wallm)
        window(hx0, hx1, y0, y1, kind, bool(style.get('shutter')) and kind != 'window_small', kind == 'window_balcony' and style.get('iron', True), style, lit)
        if kind == 'window_closed' and bool(style.get('shutter')):
            box(((hx0 + hx1) / 2, 0.02, (y0 + y1) / 2), (hx1 - hx0, 0.05, y1 - y0), MATS['shutter']['mat'])
            for j in range(int((y1 - y0) / 0.11)):
                box(((hx0 + hx1) / 2, -0.02, y0 + 0.08 + j * 0.11), (hx1 - hx0 - 0.06, 0.03, 0.05), MATS['shutter']['mat'])
        # Storey band.
        box((BAY / 2, -0.05, 0.06), (BAY, 0.14, 0.12), MATS['trim']['mat'])
        if kind == 'window_top':
            box((BAY / 2, -0.18, h - 0.2), (BAY, 0.4, 0.22), MATS['trim']['mat'])
            box((BAY / 2, -0.1, h - 0.45), (BAY, 0.24, 0.12), MATS['trim']['mat'])
    elif kind == 'arcade':
        h = GROUND
        arch_wall(BAY, h, 0.45, BAY - 0.45, 2.6, wallm)
        box((BAY / 2, 2.5, h / 2), (BAY, 0.1, h), MATS['shade']['mat'])
        # Shop glow deep inside the arcade.
        box((BAY / 2, 2.4, 1.4), (1.8, 0.05, 2.2), MATS['shop_lit' if lit else 'shop']['mat'])
        box((BAY / 2, -0.06, h - 0.15), (BAY, 0.16, 0.3), MATS['trim']['mat'])
    elif kind in ('shop', 'shop_awning'):
        h = GROUND
        wall_with_hole(BAY, h, 0.35, BAY - 0.35, 0.35, 3.1, wallm)
        box((BAY / 2, 0.3, 1.7), (BAY - 0.7, 0.04, 2.7), MATS['shop_lit' if lit else 'shop']['mat'])
        box((BAY / 2, 0.25, 1.7), (0.08, 0.08, 2.7), MATS['frame']['mat'])
        box((BAY / 2, -0.04, 3.55), (BAY - 0.3, 0.1, 0.55), MATS['sign']['mat'])
        if kind == 'shop_awning':
            stripes = 8
            for i in range(stripes):
                m = MATS['awning_a' if i % 2 else 'awning_b']['mat']
                o = box((0.35 + (i + 0.5) * (BAY - 0.7) / stripes, -0.55, 3.05), ((BAY - 0.7) / stripes, 1.2, 0.05), m)
                o.rotation_euler = (math.radians(-28), 0, 0)
            box((BAY / 2, -1.05, 2.8), (BAY - 0.7, 0.05, 0.25), MATS['awning_a']['mat'])
    elif kind == 'door':
        h = GROUND
        wall_with_hole(BAY, h, BAY / 2 - 0.75, BAY / 2 + 0.75, 0.0, 3.0, wallm)
        box((BAY / 2, 0.3, 1.5), (1.5, 0.08, 3.0), MATS['door']['mat'])
        r = 0.75
        for i in range(10):
            a = math.pi * i / 10
            box((BAY / 2 + math.cos(a) * r, -0.03, 3.0 + math.sin(a) * r * 0.5), (0.22, 0.1, 0.2), MATS['trim']['mat'])
    elif kind in ('curtain', 'curtain_top'):
        # Glass curtain wall: floor-to-ceiling glazing between slim mullions and a spandrel band.
        h = STOREY
        box((BAY / 2, 0.25, h / 2), (BAY, 0.1, h), MATS['curtain_lit' if lit else 'curtain']['mat'])
        for x in (0.02, BAY / 2, BAY - 0.02):
            box((x, 0.12, h / 2), (0.08, 0.16, h), MATS['mullion']['mat'])
        box((BAY / 2, 0.12, 0.25), (BAY, 0.16, 0.5), MATS['mullion']['mat'])
        if kind == 'curtain_top':
            box((BAY / 2, 0.05, h - 0.3), (BAY, 0.3, 0.6), MATS['mullion']['mat'])
    elif kind in ('office', 'office_top'):
        # Ribbon windows: a continuous glazing band over a solid spandrel.
        h = STOREY
        box((BAY / 2, 0.2, 0.6), (BAY, 0.4, 1.2), wallm)
        box((BAY / 2, 0.2, h - 0.3), (BAY, 0.4, 0.6), wallm)
        box((BAY / 2, 0.3, 1.85), (BAY, 0.06, 1.3), MATS['curtain_lit' if lit else 'curtain']['mat'])
        box((BAY / 2, 0.24, 1.85), (0.06, 0.06, 1.3), MATS['mullion']['mat'])
        if kind == 'office_top':
            box((BAY / 2, -0.1, h - 0.2), (BAY, 0.4, 0.4), MATS['trim']['mat'])
    elif kind == 'blank':
        h = STOREY
        box((BAY / 2, 0.2, h / 2), (BAY, 0.4, h), wallm)
        box((BAY / 2, -0.05, 0.06), (BAY, 0.14, 0.12), MATS['trim']['mat'])
    return h


def setup_scene():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:  # noqa: BLE001
        pass
    sc.view_settings.view_transform = 'Standard'
    sc.render.film_transparent = False
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = cam
    w = bpy.data.worlds.new('sky')
    w.use_nodes = True
    sc.world = w
    return cam


def sky(mode):
    """'color': soft sky dome (brighter overhead) — albedo with AO; 'flat': emission-only passes."""
    nt = bpy.context.scene.world.node_tree
    bg = nt.nodes['Background']
    if mode == 'color':
        grad = nt.nodes.get('grad') or nt.nodes.new('ShaderNodeTexGradient')
        grad.name = 'grad'
        geo = nt.nodes.get('geo') or nt.nodes.new('ShaderNodeTexCoord')
        geo.name = 'geo'
        sep = nt.nodes.get('sep') or nt.nodes.new('ShaderNodeSeparateXYZ')
        sep.name = 'sep'
        mapr = nt.nodes.get('mapr') or nt.nodes.new('ShaderNodeMapRange')
        mapr.name = 'mapr'
        nt.links.new(geo.outputs['Generated'], sep.inputs['Vector'])
        nt.links.new(sep.outputs['Z'], mapr.inputs['Value'])
        mapr.inputs['From Min'].default_value = -1
        mapr.inputs['From Max'].default_value = 1
        mapr.inputs['To Min'].default_value = 0.55
        mapr.inputs['To Max'].default_value = 1.45
        nt.links.new(mapr.outputs['Result'], bg.inputs['Strength'])
        bg.inputs['Color'].default_value = (1, 1, 1, 1)
    else:
        for l in list(nt.links):
            if l.to_socket == bg.inputs['Strength']:
                nt.links.remove(l)
        bg.inputs['Strength'].default_value = 0.0


def pass_materials(mode):
    """Switch every material for a pass: 'color' (normal), 'lit' (emission only), 'rough' (roughness as grey)."""
    for name, d in MATS.items():
        m = d['mat']
        nt = m.node_tree
        out = nt.nodes['Material Output']
        b = nt.nodes['Principled BSDF']
        em = nt.nodes.get('passem') or nt.nodes.new('ShaderNodeEmission')
        em.name = 'passem'
        if mode == 'color':
            nt.links.new(b.outputs['BSDF'], out.inputs['Surface'])
            continue
        if mode == 'lit':
            em.inputs['Color'].default_value = lin(d['emit']) if d['emit'] else (0, 0, 0, 1)
            em.inputs['Strength'].default_value = 1.0
        elif mode == 'mask':
            v = 1.0 if name == 'wall' else 0.0
            em.inputs['Color'].default_value = (v, v, v, 1)
            em.inputs['Strength'].default_value = 1.0
        else:
            r = d['rough']
            em.inputs['Color'].default_value = (r, r, r, 1)
            em.inputs['Strength'].default_value = 1.0
        nt.links.new(em.outputs['Emission'], out.inputs['Surface'])


def render_tile(cam, h, path, px):
    sc = bpy.context.scene
    sc.render.resolution_x = px
    sc.render.resolution_y = int(round(px * h / BAY))
    cam.data.ortho_scale = BAY
    cam.location = (BAY / 2, -10, h / 2)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def build_city(city):
    st = STYLES[city]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    mat('wall', 0xf4f2ee, 0.85, noise=0.12)  # near-white: each building's tint is applied in game
    mat('trim', st['trim'], 0.8, noise=0.05)
    mat('frame', st['frame'], 0.5)
    mat('glass', 0x2a3a4e, 0.08, 0.3)
    mat('glass_lit', 0x6a5a40, 0.1, 0.1, emit=0xffc27a)
    mat('shutter', st['shutter'] or 0x808080, 0.6)
    mat('iron', 0x1d2226, 0.4, 0.6)
    mat('shade', 0x1a1612, 0.9)
    mat('shop', 0x3a3530, 0.2, 0.2)
    mat('shop_lit', 0xfff0d0, 0.2, emit=0xffd9a0)
    mat('sign', st['sign'], 0.5)
    mat('awning_a', st['awning'], 0.7)
    mat('awning_b', 0xf4f2ec, 0.7)
    mat('door', 0x5a3a24, 0.6)
    mat('curtain', st.get('glass', 0x5f87a8), 0.06, 0.6)
    mat('curtain_lit', 0x8a8070, 0.1, 0.3, emit=0xffe2b0)
    mat('mullion', 0xc8ccd2, 0.35, 0.8)
    cam = setup_scene()
    tmp = os.path.join(os.path.dirname(__file__), 'cache', 'tiles')  # intermediate renders, not shipped
    os.makedirs(tmp, exist_ok=True)
    for mode in ('color', 'lit', 'rough', 'mask'):
        sky(mode)
        pass_materials(mode)
        for (col, row), (kind, lit) in FACADE_TILES.items():
            h = module(kind, st, lit)
            bpy.context.scene.cycles.samples = 20 if mode == 'color' else 2
            bpy.context.scene.cycles.use_denoising = mode == 'color'
            render_tile(cam, h, os.path.join(tmp, f'{city}-{mode}-{col}-{row}.png'), TILE_PX)
    # Blender's Python has no PIL: the system Python assembles the atlases.
    import subprocess
    subprocess.run(['python3', os.path.join(os.path.dirname(__file__), 'compose_atlas.py'), OUT, city], check=True)
    print('ATLAS', city)


for c in CITIES:
    build_city(c)
