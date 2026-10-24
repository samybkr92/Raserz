"""Normalize and optimize a GLB for the game (headless Blender).

Usage:
  blender -b --python tools/blender/optimize_model.py -- IN.glb OUT.glb [--length 4.2] [--tris 12000] [--forward +z]

- Applies all transforms and recenters: origin at the bottom-center of the model.
- Scales so the longest horizontal side equals --length meters (cars) or the height
  equals --height meters (characters).
- Rotates so the model faces +Z (the game's forward axis) when --forward is given.
- Decimates meshes so the whole model stays under --tris triangles.
- Exports a single GLB with embedded textures.
"""
import sys
import math
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst = argv[0], argv[1]
opts = {"--length": None, "--height": None, "--tris": "15000", "--forward": "+z"}
i = 2
while i < len(argv):
    opts[argv[i]] = argv[i + 1]
    i += 2

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise SystemExit("no meshes in " + src)

# Rotate to face +Z in glTF space (Blender -Y). glTF +Z == Blender -Y.
turn = {"+z": 0, "-z": math.pi, "+x": -math.pi / 2, "-x": math.pi / 2}[opts["--forward"]]
roots = [o for o in bpy.context.scene.objects if o.parent is None]
for r in roots:
    r.rotation_mode = "XYZ"
    r.rotation_euler.z += turn
bpy.context.view_layer.update()

# Bounds in world space.
def bounds():
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector((min(lo.x, w.x), min(lo.y, w.y), min(lo.z, w.z)))
            hi = Vector((max(hi.x, w.x), max(hi.y, w.y), max(hi.z, w.z)))
    return lo, hi

lo, hi = bounds()
size = hi - lo
scale = 1.0
if opts["--length"]:
    scale = float(opts["--length"]) / max(size.x, size.y)
elif opts["--height"]:
    scale = float(opts["--height"]) / size.z
offset = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
for r in roots:
    r.location = (r.location - offset) * scale
    r.scale = r.scale * scale
bpy.context.view_layer.update()

# Decimate to budget, proportionally per mesh.
def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)
total = sum(tri_count(o) for o in meshes)
budget = int(opts["--tris"])
if total > budget:
    ratio = budget / total
    for o in meshes:
        mod = o.modifiers.new("decimate", "DECIMATE")
        mod.ratio = ratio
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)

after = sum(tri_count(o) for o in meshes)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_apply=True, export_image_format="AUTO")
lo2, hi2 = bounds()
print(f"OPTIMIZED {src} -> {dst}: tris {total} -> {after}, size {tuple(round(v, 2) for v in (hi2 - lo2))}")
