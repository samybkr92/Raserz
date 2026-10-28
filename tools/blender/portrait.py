"""Hero portraits for the menus: a driver from people.py standing in a dark studio, rim-lit in their colour
-> public/ui/heroes/<id>.png (convert to webp afterwards).

Usage: blender -b --python tools/blender/portrait.py -- OUT_DIR id [id ...]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import human  # noqa: E402
import mocap  # noqa: E402
import people  # noqa: E402
from bmeshkit import lin, reset  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, IDS = argv[0], argv[1:]
RIM = {'leo': 0x3a7aff, 'eva': 0xff3a7a}


def light(name, kind, energy, colour, loc, look=(0, 0, 1.2), size=1.0):
    ob = bpy.data.objects.new(name, bpy.data.lights.new(name, kind))
    ob.data.energy = energy
    ob.data.color = lin(colour)[:3]
    if kind == 'AREA':
        ob.data.size = size
    ob.location = loc
    ob.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(ob)
    return ob


def portrait(cid):
    reset()
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    arm, _ = human.make_human(cid, people.HUMANS[cid])
    if mocap.available():
        mocap.retarget(arm, [('ual1', 'Idle_Loop', 1)], (0, 60), f'{cid}_idle')
    sc = bpy.context.scene
    sc.frame_set(18)
    # Dark studio: a floor that fades into black.
    bpy.ops.mesh.primitive_plane_add(size=30)
    floor = bpy.context.active_object
    mat = bpy.data.materials.new('floor')
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (0.02, 0.02, 0.022, 1)
    bsdf.inputs['Roughness'].default_value = 0.35
    floor.data.materials.append(mat)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.004, 0.005, 1)
    sc.world = w
    light('key', 'AREA', 420, 0xfff0e0, (-1.6, -2.4, 2.4), size=1.6)
    light('fill', 'AREA', 60, 0xdfe8ff, (2.2, -2.0, 1.4), size=2.0)
    rim = RIM.get(cid, 0xffffff)
    light('rimL', 'AREA', 650, rim, (-1.4, 1.6, 2.0), size=0.8)
    light('rimR', 'AREA', 650, rim, (1.4, 1.6, 2.0), size=0.8)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    # Thigh-up, a touch below eye level so the driver looks a little heroic.
    cam.data.lens = 70
    cam.location = (0.6, -3.2, 1.3)
    cam.rotation_euler = (Vector((0, 0, 1.28)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 600, 800
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    sc.render.filepath = os.path.join(OUT, f'{cid}.png')
    bpy.ops.render.render(write_still=True)


os.makedirs(OUT, exist_ok=True)
for cid in IDS:
    portrait(cid)
print('done')
