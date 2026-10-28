"""Quaternius Universal Animation Library clips (CC0, motion capture) retargeted onto the MakeHuman game-engine
skeleton (human.py). Both rigs use Unreal-mannequin bone names and face -Y.

Retargeting copies each bone's rotation away from its rest pose (in armature space) onto the target bone, after
aligning the target's rest directions to the library's T-pose; the pelvis also takes the library's hip motion,
scaled to the person's height. Data: UAL_DIR (default /root/ual), fetched with the 3d-assets tools or from
https://quaternius.itch.io/universal-animation-library (and -2).
"""
import os

import bpy
from mathutils import Matrix, Vector

UAL_DIR = os.environ.get('UAL_DIR', '/root/ual')
FILES = {
    'ual1': 'Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb',
    'ual2': 'Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb',
}
NAME = {'head': 'Head'}   # MakeHuman bone -> library bone where they differ


def available():
    return all(os.path.isfile(os.path.join(UAL_DIR, f)) for f in FILES.values())


def _import(lib):
    """Bring the library armature (and its clips) into the scene; meshes dropped."""
    before = set(bpy.data.objects)
    actions_before = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.join(UAL_DIR, FILES[lib]))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    for o in new:
        if o is not arm:
            bpy.data.objects.remove(o)
    arm.name = f'UAL_{lib}'
    clips = {a.name[:-len('_Armature')] if a.name.endswith('_Armature') else a.name: a
             for a in bpy.data.actions if a not in actions_before}
    return arm, clips


def _depth(b):
    d = 0
    while b.parent:
        b, d = b.parent, d + 1
    return d


def retarget(dst, sequence, frames, name):
    """Bake `sequence` [(lib, clip, repeats), ...] onto armature `dst` over scene frames frames=(start, end),
    time-scaled so the whole sequence fills the range exactly (so it loops with the scene). Returns the action."""
    libs = {}
    for lib, _, _ in sequence:
        if lib not in libs:
            libs[lib] = _import(lib)
    spans = []
    for lib, clip, reps in sequence:
        arm, clips = libs[lib]
        act = clips[clip]
        f0, f1 = act.frame_range
        spans.append((arm, act, f0, f1 - f0, reps))
    total = sum(length * reps for *_, length, reps in spans)
    sc = bpy.context.scene
    bones = sorted([b for b in dst.data.bones if b.name != 'Root'], key=_depth)
    rest_dst = {b.name: b.matrix_local.copy() for b in bones}
    tref, rest_src = {}, {}
    src_any = spans[0][0]
    for b in bones:
        sb = src_any.data.bones.get(NAME.get(b.name, b.name))
        if sb is None:
            continue
        rest_src[b.name] = sb.matrix_local.to_quaternion()
        ds = (sb.tail_local - sb.head_local).normalized()
        dt = (b.tail_local - b.head_local).normalized()
        tref[b.name] = dt.rotation_difference(ds) @ b.matrix_local.to_quaternion()
    hip_src = src_any.data.bones['pelvis'].head_local
    hip_dst = dst.data.bones['pelvis'].head_local
    ratio = hip_dst.z / max(hip_src.z, 1e-3)

    action = bpy.data.actions.new(name)
    dst.animation_data_create()
    dst.animation_data.action = action
    for pb in dst.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    start, end = frames
    for f in range(start, end + 1):
        # Which clip, and where in it, this scene frame falls.
        t = (f - start) / (end - start) * total
        for arm, act, f0, length, reps in spans:
            if t <= length * reps + 1e-6:
                local = t % length if t < length * reps - 1e-6 else length
                break
            t -= length * reps
        arm.animation_data.action = act
        sc.frame_set(int(f0 + local), subframe=(f0 + local) % 1)
        mats = {}
        for b in bones:
            pb = dst.pose.bones[b.name]
            parent = b.parent
            pm = mats.get(parent.name, parent.matrix_local) if parent else Matrix.Identity(4)
            local_rest = (parent.matrix_local.inverted() @ b.matrix_local) if parent else b.matrix_local
            base = pm @ local_rest
            sname = NAME.get(b.name, b.name)
            if b.name in tref:
                spb = arm.pose.bones[sname]
                rot = (spb.matrix.to_quaternion() @ rest_src[b.name].inverted()) @ tref[b.name]
            else:
                rot = base.to_quaternion()
            loc = base.translation
            if b.name == 'pelvis':
                spb = arm.pose.bones['pelvis']
                loc = hip_dst + (spb.head - hip_src) * ratio
            m = Matrix.LocRotScale(loc, rot, Vector((1, 1, 1)))
            mats[b.name] = m
            basis = base.inverted() @ m
            pb.rotation_quaternion = basis.to_quaternion()
            pb.keyframe_insert('rotation_quaternion', frame=f)
            if b.name == 'pelvis':
                pb.location = basis.translation
                pb.keyframe_insert('location', frame=f)
    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
    # Drop the libraries: their armatures and the ~43 clips each must not be exported.
    for arm, clips in libs.values():
        bpy.data.objects.remove(arm)
        for a in clips.values():
            bpy.data.actions.remove(a)
    return action
