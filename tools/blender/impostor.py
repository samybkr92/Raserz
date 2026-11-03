"""Tree impostors: a realistic CC0 Poly Haven tree rendered from 8 directions into one RGBA strip
(public/models/hero/impostor_<name>.webp, 8 x 512 px), drawn in game as camera-facing cards (src/gfx/impostor.ts).
Soft sky light only (albedo with ambient occlusion); the game adds its own sun, sky and night lighting.

Usage: blender -b --python tools/blender/impostor.py -- OUT_DIR name=path/to/model.gltf [name=...]
Prints one line per tree: IMPOSTOR name height width (metres), for src/gfx/impostor.ts.
"""
import math
import os
import subprocess
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, JOBS = argv[0], [a.split('=', 1) for a in argv[1:]]
VIEWS, PX = 8, 512


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x = sc.render.resolution_y = PX
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('sky')
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    # Brighter overhead than at the horizon: leaves on top read lighter, the inner canopy darker.
    grad = w.node_tree.nodes.new('ShaderNodeTexGradient')
    tc = w.node_tree.nodes.new('ShaderNodeTexCoord')
    sep = w.node_tree.nodes.new('ShaderNodeSeparateXYZ')
    mr = w.node_tree.nodes.new('ShaderNodeMapRange')
    w.node_tree.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    w.node_tree.links.new(sep.outputs['Z'], mr.inputs['Value'])
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = -1, 1
    mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 0.35, 1.6
    w.node_tree.links.new(mr.outputs['Result'], bg.inputs['Strength'])
    bg.inputs['Color'].default_value = (1, 1, 1, 1)
    del grad
    sc.world = w


def bake(name, path):
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    lo, hi = Vector((1e9, 1e9, 1e9)), Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
    centre = (lo + hi) / 2
    height = hi.z - lo.z
    width = max(hi.x - lo.x, hi.y - lo.y)
    size = max(height, width) * 1.02
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = size
    bpy.context.scene.camera = cam
    # Square frames: the tree's foot sits on the bottom edge, centred.
    look = Vector((centre.x, centre.y, lo.z + size / 2))
    tmp = os.path.join(os.path.dirname(__file__), 'cache', 'impostor')
    os.makedirs(tmp, exist_ok=True)
    frames = []
    for v in range(VIEWS):
        a = v * 2 * math.pi / VIEWS
        d = Vector((math.sin(a), -math.cos(a), 0))
        cam.location = look + d * (size * 3)
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        f = os.path.join(tmp, f'{name}_{v}.png')
        bpy.context.scene.render.filepath = f
        bpy.ops.render.render(write_still=True)
        frames.append(f)
    out = os.path.join(OUT, f'impostor_{name}.webp')
    # Blender's Python has no PIL: the system Python packs the strip.
    subprocess.run(['python3', '-c', (
        'import sys; from PIL import Image; fs = sys.argv[2:]; s = Image.new("RGBA", (len(fs) * {px}, {px}));'
        '[s.paste(Image.open(f).convert("RGBA"), (i * {px}, 0)) for i, f in enumerate(fs)]; s.save(sys.argv[1], quality=88)'
    ).format(px=PX), out, *frames], check=True)
    print(f'IMPOSTOR {name} {height:.2f} {width:.2f} {size:.2f}')


os.makedirs(OUT, exist_ok=True)
for name, path in JOBS:
    bake(name, path)
print('done')
