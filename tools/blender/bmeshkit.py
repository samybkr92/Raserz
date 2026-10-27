"""bmesh modelling helpers shared by the Blender asset scripts (props.py, buggy.py)."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector  # noqa: F401  (re-exported for scripts)

def lin(hexv: int) -> tuple:
    """sRGB hex -> linear RGBA (Blender colour inputs and glTF factors are linear)."""
    out = []
    for k in (16, 8, 0):
        c = ((hexv >> k) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def reset() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name: str, color: int, rough: float = 0.6, metal: float = 0.0, emit: int | None = None, strength: float = 0.0,
             double: bool = False, vcol: bool = False) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit is not None:
        b.inputs['Emission Color'].default_value = lin(emit)
        b.inputs['Emission Strength'].default_value = strength
    if vcol:
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Col'
        nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    m.use_backface_culling = not double
    return m


class Mesh:
    """Small bmesh builder: faces carry a material slot and an optional vertex colour."""

    def __init__(self, name: str):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.color.new('Col')
        self.mats: list[bpy.types.Material] = []

    def slot(self, m: bpy.types.Material) -> int:
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m, color=(1, 1, 1, 1)):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs)
        f.material_index = self.slot(m)
        for lp in f.loops:
            lp[self.col] = color
        return f

    def grid(self, rows, m, closed_u=True, colors=None, cap_start=False, cap_end=False):
        """rows: list of rings (lists of Vector). Quads between consecutive rings."""
        vr = [[self.bm.verts.new(p) for p in r] for r in rows]
        n = len(rows[0])
        si = self.slot(m)
        for k in range(len(vr) - 1):
            for i in range(n if closed_u else n - 1):
                j = (i + 1) % n
                f = self.bm.faces.new((vr[k][i], vr[k][j], vr[k + 1][j], vr[k + 1][i]))
                f.material_index = si
                c = colors(k, i) if colors else (1, 1, 1, 1)
                for lp in f.loops:
                    lp[self.col] = c
        if cap_start:
            f = self.bm.faces.new(list(reversed(vr[0])))
            f.material_index = si
        if cap_end:
            f = self.bm.faces.new(vr[-1])
            f.material_index = si
        return vr

    def box(self, c, size, m, color=(1, 1, 1, 1), rot: Matrix | None = None):
        x, y, z = (s / 2 for s in size)
        P = [Vector((sx * x, sy * y, sz * z)) for sx, sy, sz in
             [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]]
        if rot:
            P = [rot @ p for p in P]
        P = [p + Vector(c) for p in P]
        for idx in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
            self.face([P[i] for i in idx], m, color)

    def cyl(self, a, b, r0, r1, m, seg=12, color=(1, 1, 1, 1), caps=True):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        t = axis.orthogonal().normalized()
        u = axis.cross(t)
        rings = []
        for c, r in ((a, r0), (b, r1)):
            rings.append([c + (t * math.cos(2 * math.pi * i / seg) + u * math.sin(2 * math.pi * i / seg)) * r for i in range(seg)])
        self.grid(rings, m, colors=lambda k, i: color, cap_start=caps, cap_end=caps)

    def sphere(self, c, r, m, seg=12, rings=8, color=(1, 1, 1, 1), scale=(1, 1, 1), half=False):
        c = Vector(c)
        kmax = rings // 2 if half else rings - 1
        rows = []
        for k in range(1, kmax + 1):
            th = math.pi * k / rings
            rows.append([c + Vector((math.sin(th) * math.cos(math.tau * i / seg) * r * scale[0],
                                     math.sin(th) * math.sin(math.tau * i / seg) * r * scale[1],
                                     math.cos(th) * r * scale[2])) for i in range(seg)])
        vr = self.grid(rows, m, colors=lambda k, i: color) if len(rows) > 1 else [[self.bm.verts.new(p) for p in rows[0]]]
        si = self.slot(m)

        def fan(ring, pole, flip):
            for i in range(seg):
                tri = (ring[i], ring[(i + 1) % seg], pole)
                f = self.bm.faces.new(tri[::-1] if flip else tri)
                f.material_index = si
                for lp in f.loops:
                    lp[self.col] = color
        fan(vr[0], self.bm.verts.new(c + Vector((0, 0, r * scale[2]))), False)
        if not half:
            fan(vr[-1], self.bm.verts.new(c - Vector((0, 0, r * scale[2]))), True)

    def build(self, smooth_angle: float = 35.0, bevel: float = 0.0) -> bpy.types.Object:
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for p in me.polygons:
            p.use_smooth = True
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
        try:
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
        except Exception:  # noqa: BLE001 - older Blender
            pass
        if bevel > 0:
            bv = ob.modifiers.new('bevel', 'BEVEL')
            bv.width = bevel
            bv.segments = 2
            bv.limit_method = 'ANGLE'
            bv.harden_normals = True
        ob.select_set(False)
        return ob


