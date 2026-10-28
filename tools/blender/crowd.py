"""Trackside fans from MakeHuman (CC0, see human.py): public/models/hero/spectator_<pose>[_<variant>].glb.

The low-poly proxy body is posed (cheering or clapping) and baked to a static mesh with its clothes painted in
vertex colours: the shirt is pure white so the game tints each fan (cityView.ts), skin is sampled from the
MakeHuman skin texture, trousers and shoes are plain colours, plus a decimated hair cap. Facing +X, feet at 0.

Usage: blender -b --python tools/blender/crowd.py -- OUT_DIR [PREVIEW_DIR]
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
import human as H  # noqa: E402
from bmeshkit import export, material, reset  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'public/models/hero'
PREVIEW = argv[1] if len(argv) > 1 else None

VARIANTS = {
    '': dict(gender=1.0, race={'caucasian': 0.8, 'african': 0.2}, skin=('young_caucasian_male', 0xd09a74), hair=('short02', 0x2a1810),
             pants=0x1f2a44, shoes=0x1c1c20),
    'b': dict(gender=0.0, race={'caucasian': 0.7, 'asian': 0.3}, skin=('young_caucasian_female', 0xe8c0a0), hair=('ponytail01', 0x4a2a16),
              pants=0x2a2a30, shoes=0xe8e8e8, proportions=0.7),
    'c': dict(gender=1.0, race={'african': 1.0}, skin=('young_african_male', 0x5a3a28), hair=('short01', 0x141010),
              pants=0x3a3530, shoes=0xf2f2f2, muscle=0.6),
}

# Where the clothes are, by the bone that moves a vertex most.
SHIRT = {'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r'}
PANTS = {'pelvis', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r'}
SHOES = {'foot_l', 'foot_r', 'ball_l', 'ball_r'}

# Arm directions (armature space, character facing -Y): upper arm, forearm.
POSES = {
    'cheer': ((0.38, -0.08, 0.92), (0.18, -0.12, 1.0)),
    'stand': ((0.22, -0.32, -0.92), (-0.55, -0.85, 0.25)),   # clapping in front of the chest
}


def aim(arm, s, up_dir, fore_dir):
    sx = 1 if s == 'l' else -1
    ua, la = arm.pose.bones[f'upperarm_{s}'], arm.pose.bones[f'lowerarm_{s}']
    d1 = Vector((up_dir[0] * sx, up_dir[1], up_dir[2]))
    d2 = Vector((fore_dir[0] * sx, fore_dir[1], fore_dir[2]))
    B1 = ua.bone.matrix_local.to_3x3()
    r1 = (ua.bone.tail_local - ua.bone.head_local).rotation_difference(d1).to_matrix()
    ua.rotation_mode = la.rotation_mode = 'QUATERNION'
    ua.rotation_quaternion = (B1.inverted() @ r1 @ B1).to_quaternion()
    B2 = la.bone.matrix_local.to_3x3()
    u = r1 @ (la.bone.tail_local - la.bone.head_local)
    r2 = u.rotation_difference(d2).to_matrix()
    la.rotation_quaternion = (B2.inverted() @ r1.inverted() @ r2 @ r1 @ B2).to_quaternion()


def fan(variant, pose):
    spec = VARIANTS[variant]
    co = H.morph(spec)
    female = spec['gender'] < 0.5
    body_c = H.read_mhclo(H._find('proxymeshes', 'proxy741', '.proxy'))
    bv, bvt, bfaces = H.read_obj(os.path.join(body_c['dir'], body_c['obj_file']))
    hair_name, hair_col = spec['hair']
    hair_c = H.read_mhclo(H._find('hair', hair_name, '.mhclo'))
    hv, hvt, hfaces = H.read_obj(os.path.join(hair_c['dir'], hair_c['obj_file']))
    fitted = [H.to_blender(H.fit(c, co)) for c in (body_c, hair_c)]
    g = H.to_blender(co[H._group('joint-ground')].mean(0)[None])[0]
    shift = np.array([g[0], g[1], fitted[0][:, 2].min()])
    arm, bones = H.skeleton('fan_rig', co, shift)
    m = material('body', 0xffffff, 0.8, vcol=True)

    # Skin texture for sampling face / arm colours.
    sm = H.read_mhmat(H._find('skins', spec['skin'][0], '.mhmat'))
    skin_img = H.texture(os.path.join(sm['dir'], sm['diffuseTexture']), 256, spec['skin'][1], 0.85, bvt)
    w, h = skin_img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    skin_img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)

    obs = []
    for nm, (c, v, vt, faces), pts in zip(('body', 'hair'), ((body_c, bv, bvt, bfaces), (hair_c, hv, hvt, hfaces)), fitted):
        ob, used = H.build_mesh(f'fan_{nm}', pts - shift, faces, vt, m)
        H.skin(ob, c, bones, used)
        if nm == 'hair':
            dec = ob.modifiers.new('lod', 'DECIMATE')
            dec.ratio = min(1.0, 260 / max(1, len(ob.data.polygons)))
            with bpy.context.temp_override(object=ob, active_object=ob):
                bpy.ops.object.modifier_apply(modifier='lod')
        ob.parent = arm
        ob.modifiers.new('rig', 'ARMATURE').object = arm
        obs.append(ob)

    for s in 'lr':
        aim(arm, s, *POSES[pose])
    bpy.context.view_layer.update()

    # Bake the pose into plain meshes, colour them, join, face +X.
    dg = bpy.context.evaluated_depsgraph_get()
    finals = []
    for ob in obs:
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        groups = {vg.index: vg.name for vg in ob.vertex_groups}
        main = []
        for vtx in ob.data.vertices:
            best = max(vtx.groups, key=lambda e: e.weight, default=None)
            main.append(groups[best.group] if best else '')
        col = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        uv = me.uv_layers.active.data if me.uv_layers.active else None
        hair_rgb = tuple(H._srgb(hair_col)) + (1.0,)
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                if ob.name.endswith('hair'):
                    c = hair_rgb
                elif main[vi] in SHIRT:
                    c = (1.0, 1.0, 1.0, 1.0)
                elif main[vi] in PANTS:
                    c = tuple(H._srgb(spec['pants'])) + (1.0,)
                elif main[vi] in SHOES:
                    c = tuple(H._srgb(spec['shoes'])) + (1.0,)
                else:
                    u, vv = uv[li].uv if uv else (0.5, 0.5)
                    c = tuple(px[min(h - 1, int((vv % 1) * h)), min(w - 1, int((u % 1) * w)), :3]) + (1.0,)
                col.data[li].color_srgb = c
        nob = bpy.data.objects.new(ob.name + '_baked', me)
        bpy.context.scene.collection.objects.link(nob)
        finals.append(nob)
    for ob in obs + [arm]:
        bpy.data.objects.remove(ob)
    with bpy.context.temp_override(active_object=finals[0], selected_editable_objects=finals):
        bpy.ops.object.join()
    fan_ob = finals[0]
    fan_ob.name = 'fan'
    fan_ob.data.materials.clear()
    fan_ob.data.materials.append(m)
    fan_ob.data.transform(Matrix.Rotation(np.pi / 2, 4, 'Z'))   # -Y -> +X
    for uvl in list(fan_ob.data.uv_layers):
        fan_ob.data.uv_layers.remove(uvl)
    fan_ob.data.color_attributes.active_color = fan_ob.data.color_attributes['Col']
    return fan_ob


for variant in VARIANTS:
    for pose in POSES:
        reset()
        fan(variant, pose)
        export(f'spectator_{pose}{"_" + variant if variant else ""}', OUT, PREVIEW)
print('done')
