"""Real surface detail for the paddock scenes: Poly Haven (CC0) PBR maps on the flat-coloured scene materials.

Each surface kind (plaster, planks, bark, roof tiles, fabric, stone...) is one 512 px set: a neutral grey detail
map that the scene's own colour tints (so every country keeps its palette), plus normal and roughness maps.
Materials are matched by name (paddock_kit.M); meshes get box-mapped UVs in metres.

Data: PH_DIR (default /root/ph/tex) with <kind>_diff.jpg / _nor.jpg / _rough.jpg, made from these Poly Haven
textures (1k): see KINDS below for the source ids. Credit: public/env/LICENSE.txt.
"""
import os

import bmesh
import bpy

PH = os.environ.get('PH_DIR', '/root/ph/tex')

# kind: (Poly Haven id, real-world size of one texture tile in metres)
KINDS = {
    'plaster': ('white_plaster_02', 2.0), 'wood': ('wood_planks', 2.0), 'furniture': ('wood_table_001', 1.0),
    'log': ('bark_brown_02', 1.2), 'roof': ('clay_roof_tiles_02', 2.0), 'fabric': ('rough_linen', 0.5),
    'stone': ('sandstone_blocks_08', 2.5), 'rock': ('rock_wall_13', 5.0), 'brick': ('red_brick_03', 1.6),
    'grass': ('leafy_grass', 2.0), 'metal': ('metal_plate', 1.5), 'thatch': ('thatch_roof_angled', 2.0),
    'marble': ('marble_01', 2.0), 'tile': ('floor_tiles_06', 2.0), 'terracotta': ('terracotta_floor_tiles', 2.0),
    'paving': ('pavement_02', 2.5), 'concrete': ('concrete_floor_02', 3.0), 'sand': ('coast_sand_01', 3.0),
}

BY_NAME = {}
for kind, names in {
    'plaster': 'wall house pubfront majlis cornice arch balcony pillar dome favela fascia',
    'furniture': 'table stool bench chair counter bartop door easel crate stand ovenbase pergola shutter beam timber',
    'wood': 'deck fence',
    'log': 'log trunk stump palm_trunk bark branch',
    'roof': 'roof rooftile',
    'fabric': 'rug rug2 cushion pouf mat felt felt_roof tent tent_back awning umbrella canvas hammock',
    'rock': 'mount mesa uluru table_mtn',
    'stone': 'stone fountain pyramid',
    'brick': 'bbq_brick oven',
    'grass': 'grass grass_mat leaf pine sakura bougainvillea jungle gum_leaf',
    'metal': 'steel pole lampost hoop_pole grill brazier backboard',
    'thatch': 'thatch straw',
    'marble': 'marble',
    'tile': 'tile',
    'terracotta': 'pot amphora',
    'sand': 'dune',
}.items():
    for n in names.split():
        BY_NAME[n] = kind


def available():
    return os.path.isfile(os.path.join(PH, 'plaster_diff.jpg'))


def _plot_kind(rgb):
    """Floors: pick a ground by the scene's floor colour (linear RGB)."""
    r, g, b = rgb[:3]
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    if g > r * 1.05 and g > b:
        return 'grass'
    if r > g * 1.6:
        return 'terracotta'
    if lum > 0.35 and r >= g >= b:
        return 'paving'
    if r > g * 1.2 and lum > 0.12:
        return 'sand'
    return 'concrete'


_imgs = {}


def _image(kind, m):
    key = (kind, m)
    img = _imgs.get(key)
    try:
        if img is not None:
            img.name  # noqa: B018 - still alive (scenes are reset between builds)
            return img
    except ReferenceError:
        pass
    img = bpy.data.images.load(os.path.join(PH, f'{kind}_{m}.jpg'), check_existing=True)
    if m != 'diff':
        img.colorspace_settings.name = 'Non-Color'
    _imgs[key] = img
    return img


def _upgrade(mat, kind):
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    if bsdf.inputs['Base Color'].is_linked:
        return
    size = KINDS[kind][1]
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / size, 1 / size, 1)
    nt.links.new(tc.outputs['UV'], mp.inputs['Vector'])

    def tex(m):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = _image(kind, m)
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        return t

    d = tex('diff')
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    mix.inputs[7].default_value = bsdf.inputs['Base Color'].default_value
    nt.links.new(d.outputs['Color'], mix.inputs[6])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    n = tex('nor')
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 1.0
    nt.links.new(n.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    r = tex('rough')
    nt.links.new(r.outputs['Color'], bsdf.inputs['Roughness'])


def _box_uv(me):
    """UVs in metres, projected along each face's dominant axis (object space)."""
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            c = lp.vert.co
            lp[uvl].uv = (c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)
    bm.to_mesh(me)
    bm.free()


def kind_of(mat):
    base = mat.name.split('.')[0]
    if base in ('plot', 'plot_edge'):
        bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
        return _plot_kind(bsdf.inputs['Base Color'].default_value) if bsdf else None
    return BY_NAME.get(base)


def texturize(objects):
    """Give every scene mesh that uses a known surface material UVs and the textured version of it."""
    done = set()
    for ob in objects:
        if ob.type != 'MESH' or ob.parent_type == 'ARMATURE' or any(m.type == 'ARMATURE' for m in ob.modifiers):
            continue
        mats = [m for m in ob.data.materials if m and m.use_nodes and kind_of(m)]
        if not mats:
            continue
        if not ob.data.uv_layers:
            _box_uv(ob.data)
        for m in mats:
            if m.name not in done:
                _upgrade(m, kind_of(m))
                done.add(m.name)
    return len(done)
