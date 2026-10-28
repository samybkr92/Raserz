"""The buggy's seated driver as a MakeHuman person (CC0, see human.py): low-poly body in a one-piece race suit,
gloves and boots, posed in the cockpit with two-bone IK onto the wheel and pedals, baked to a static mesh.

Materials: 'suit' (driver's paint in game), 'glove' (gloves and boots). The helmet stays in buggy.py, placed at
the head this returns."""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

import human as H

GLOVES = {'hand_l', 'hand_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r'} | {
    f'{f}_0{k}_{s}' for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for k in (1, 2, 3) for s in 'lr'}

SPEC = dict(gender=1.0, age=0.5, muscle=0.6, weight=0.45, proportions=0.7, race={'caucasian': 0.5, 'african': 0.25, 'asian': 0.25})


def _rot(pb, R):
    """Rotate a pose bone by armature-space rotation R on top of its parent's current pose."""
    B = pb.bone.matrix_local.to_3x3()
    P = pb.parent.matrix.to_3x3() @ pb.parent.bone.matrix_local.to_3x3().inverted() if pb.parent else Matrix.Identity(3)
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (B.inverted() @ P.inverted() @ R @ P @ B).to_quaternion()


def _aim(arm, name, target_dir):
    """Turn a bone (from its current pose) so it points along target_dir, armature space."""
    bpy.context.view_layer.update()
    pb = arm.pose.bones[name]
    R = (pb.tail - pb.head).normalized().rotation_difference(target_dir.normalized()).to_matrix()
    B = pb.bone.matrix_local.to_3x3()
    par = pb.parent.matrix.to_3x3() @ pb.parent.bone.matrix_local.to_3x3().inverted() if pb.parent else Matrix.Identity(3)
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (B.inverted() @ par.inverted() @ R @ pb.matrix.to_3x3()).to_quaternion()


def _ik(arm, upper, lower, end_bone, target, pole):
    """Two-bone IK: put end_bone's head at target (armature space), bending toward pole."""
    bpy.context.view_layer.update()
    P = arm.pose.bones
    S = Vector(P[upper].head)
    L1 = (P[upper].tail - P[upper].head).length
    L2 = (Vector(P[end_bone].head) - Vector(P[lower].head)).length
    d = target - S
    dist = min(d.length, (L1 + L2) * 0.995)
    n = d.normalized()
    a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist)
    hh = math.sqrt(max(L1 * L1 - a * a, 0))
    p = (pole - n * pole.dot(n)).normalized()
    E = S + n * a + p * hh
    _aim(arm, upper, E - S)
    bpy.context.view_layer.update()
    T = S + n * dist
    lo = P[lower]
    _aim(arm, lower, T - Vector(lo.head))


def cockpit_driver(mats, seat, wheel_hands, pedals, lean=-12.0):
    """Build the posed driver. seat: pelvis position; wheel_hands: (left, right) grip points; pedals: (l, r) feet.
    mats: {'suit': material, 'glove': material}. Returns (mesh object, head centre for the helmet)."""
    co = H.morph(SPEC)
    clo = H.read_mhclo(H._find('proxymeshes', 'male1591', '.proxy'))
    v, vt, faces = H.read_obj(os.path.join(clo['dir'], clo['obj_file']))
    pts = H.to_blender(H.fit(clo, co))
    g = H.to_blender(co[H._group('joint-ground')].mean(0)[None])[0]
    shift = np.array([g[0], g[1], pts[:, 2].min()])
    arm, bones = H.skeleton('driver_rig', co, shift)
    ob, used = H.build_mesh('driver', pts - shift, faces, None, mats['suit'])
    H.skin(ob, clo, bones, used)
    ob.parent = arm
    ob.modifiers.new('rig', 'ARMATURE').object = arm

    # Sit: pelvis to the seat, lean back, legs forward to the pedals, hands to the wheel.
    vl = bpy.context.view_layer
    vl.update()
    P = arm.pose.bones
    arm.location = Vector(seat) - Vector(P['pelvis'].head)
    vl.update()
    _rot(P['pelvis'], Matrix.Rotation(math.radians(lean), 3, 'X'))
    _rot(P['neck_01'], Matrix.Rotation(math.radians(-lean * 0.8), 3, 'X'))
    vl.update()
    inv = arm.matrix_world.inverted()
    for s, k in (('l', 0), ('r', 1)):
        _ik(arm, f'thigh_{s}', f'calf_{s}', f'foot_{s}', inv @ Vector(pedals[k]), Vector((0, 0, 1)))
        sx = 1 if s == 'l' else -1
        _ik(arm, f'upperarm_{s}', f'lowerarm_{s}', f'hand_{s}', inv @ Vector(wheel_hands[k]), Vector((sx * 1.0, 0.3, -0.7)))
        _aim(arm, f'hand_{s}', Vector((sx * -0.3, -1.0, 0.1)))
        _aim(arm, f'foot_{s}', Vector((0, -0.4, 1.0)))
        for f in ('index', 'middle', 'ring', 'pinky'):
            for kk in (1, 2, 3):
                pb = P[f'{f}_0{kk}_{s}']
                pb.rotation_mode = 'XYZ'
                pb.rotation_euler = (0, 0, math.radians(45) * sx)
    vl.update()
    head = arm.matrix_world @ Vector(P['head'].head)
    head_top = arm.matrix_world @ Vector(P['head'].tail)

    # Bake to a static mesh; gloves and boots get their own material.
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.transform(arm.matrix_world)
    names = {vg.index: vg.name for vg in ob.vertex_groups}
    main = []
    for vtx in ob.data.vertices:
        best = max(vtx.groups, key=lambda e: e.weight, default=None)
        main.append(names[best.group] if best else '')
    me.materials.clear()
    me.materials.append(mats['suit'])
    me.materials.append(mats['glove'])
    for poly in me.polygons:
        gl = sum(main[i] in GLOVES for i in poly.vertices)
        poly.material_index = 1 if gl * 2 > len(poly.vertices) else 0
    # The helmet covers the head: drop it so it can't poke through.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    gone = [bm.verts[i] for i, b in enumerate(main) if b in ('head',)]
    bmesh.ops.delete(bm, geom=gone, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    for uvl in list(me.uv_layers):
        me.uv_layers.remove(uvl)
    drv = bpy.data.objects.new('driver', me)
    bpy.context.scene.collection.objects.link(drv)
    bpy.data.objects.remove(ob)
    bpy.data.objects.remove(arm)
    return drv, (head + head_top) / 2
