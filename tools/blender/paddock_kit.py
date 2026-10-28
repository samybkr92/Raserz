"""Shared kit for the driver paddock (tools/blender/paddock.py): a jointed racer rig that can be keyframed,
prop and scenery helpers, and the loop animator. Blender space: X right, Y away from the camera, Z up;
characters face -Y (towards the menu camera; glTF +Z)."""
import math
import os

import bpy
from mathutils import Vector

from bmeshkit import Mesh, lin, material

FPS = 24
LOOP = 96          # 4 s activity loop
STEP = 3           # keyframe every 3 frames

_mats: dict = {}


def M(name, color, rough=0.6, metal=0.0, emit=None, strength=0.0, double=False):
    """Cached material by name+colour."""
    key = (name, color, rough, metal, emit, strength)
    if key not in _mats:
        _mats[key] = material(name, color, rough, metal, emit, strength, double)
    return _mats[key]


def reset_mats():
    _mats.clear()


# ---------- generic geometry ----------

def lathe(S, c, prof, m, seg=20):
    """Surface of revolution around +Z through c; prof = [(radius, z)] bottom to top."""
    rows = []
    for r, z in prof:
        rows.append([Vector((c[0] + math.cos(math.tau * i / seg) * r, c[1] + math.sin(math.tau * i / seg) * r, c[2] + z)) for i in range(seg)])
    S.grid(rows, m, cap_start=prof[0][0] > 0.001, cap_end=prof[-1][0] > 0.001)


def cone(S, c, r, h, m, seg=12):
    S.cyl(c, (c[0], c[1], c[2] + h), r, 0.001, m, seg=seg)


def box(S, c, size, m, rot_z=0.0):
    from mathutils import Matrix
    S.box(c, size, m, rot=Matrix.Rotation(rot_z, 3, 'Z') if rot_z else None)


def arch_opening(S, cx, y, w, h, depth, wall_w, wall_h, m, seg=10):
    """A wall panel wall_w x wall_h with a round-headed arch opening (w x h) centred at cx; panel lies in XZ at y."""
    x0, x1 = cx - wall_w / 2, cx + wall_w / 2
    ax0, ax1 = cx - w / 2, cx + w / 2
    spring = h - w / 2
    # Side piers and the spandrel above, as boxes.
    box(S, ((x0 + ax0) / 2, y, wall_h / 2), (ax0 - x0, depth, wall_h), m)
    box(S, ((ax1 + x1) / 2, y, wall_h / 2), (x1 - ax1, depth, wall_h), m)
    box(S, (cx, y, (h + wall_h) / 2), (w, depth, wall_h - h), m)
    # Arch fill: wedges between the spring line and the top of the opening.
    for k in range(seg):
        a0, a1 = math.pi * k / seg, math.pi * (k + 1) / seg
        p0 = (cx + math.cos(a0) * w / 2, spring + math.sin(a0) * w / 2)
        p1 = (cx + math.cos(a1) * w / 2, spring + math.sin(a1) * w / 2)
        top = h
        # Quad from the arc segment up to the opening top on both faces, plus the soffit.
        for yy, flip in ((y - depth / 2, False), (y + depth / 2, True)):
            pts = [(p0[0], yy, p0[1]), (p1[0], yy, p1[1]), (p1[0], yy, top), (p0[0], yy, top)]
            S.face(pts[::-1] if flip else pts, m)
        S.face([(p0[0], y - depth / 2, p0[1]), (p0[0], y + depth / 2, p0[1]), (p1[0], y + depth / 2, p1[1]), (p1[0], y - depth / 2, p1[1])], m)


HERO_DIR = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'models', 'hero')
_palm_n = [0]


def palm(S, x, y, h=6.0, lean=0.15):
    # The detailed race palms (props.py: real fronds, bark rings) when they are built; primitive fallback otherwise.
    path = os.path.join(HERO_DIR, 'palm.glb' if _palm_n[0] % 2 == 0 else 'palm_b.glb')
    _palm_n[0] += 1
    if os.path.isfile(path):
        new = import_glb(path, (x, y, 0), 1.0, rot_z=(x * 1.7 + y * 0.9) % math.tau)
        meshes = [o for o in new if o.type == 'MESH']
        bpy.context.view_layer.update()
        top = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box) if meshes else h
        for o in new:
            if o.parent is None:
                o.scale = (h / max(top, 0.1),) * 3
        return
    trunk = M('palm_trunk', 0x8a6a48, 0.9)
    leaf = M('palm_leaf', 0x3f7a2e, 0.7, double=True)
    segs = 7
    pts = [Vector((x + math.sin(k / segs * 1.2) * lean * h * 0.3, y, k / segs * h)) for k in range(segs + 1)]
    for k in range(segs):
        S.cyl(pts[k], pts[k + 1], 0.2 - k * 0.012, 0.19 - k * 0.012, trunk, seg=8)
    top = pts[-1]
    for k in range(9):
        a = math.tau * k / 9
        d = Vector((math.cos(a), math.sin(a), 0))
        mid = top + d * 1.4 + Vector((0, 0, 0.45))
        tip = top + d * 2.8 + Vector((0, 0, -0.6))
        side = Vector((-d.y, d.x, 0)) * 0.42
        S.face([top, mid + side, tip, mid - side], leaf)
    S.sphere(top + Vector((0, 0, -0.15)), 0.32, M('coconut', 0x5a3a1e, 0.8), seg=8, rings=5)


def round_tree(S, x, y, h, color, trunk_c=0x6a4a30, r=1.6):
    S.cyl((x, y, 0), (x, y, h * 0.55), 0.16, 0.12, M('trunk', trunk_c, 0.9), seg=8)
    leaf = M('leaf', color, 0.8)
    for dx, dy, dz, rr in ((0, 0, 0.75, 1.0), (0.5, 0.2, 0.6, 0.75), (-0.5, -0.1, 0.62, 0.7), (0.1, -0.4, 0.9, 0.7)):
        S.sphere((x + dx * r, y + dy * r, h * dz), r * rr, leaf, seg=12, rings=8)


def pine(S, x, y, h, color=0x2f5a36):
    S.cyl((x, y, 0), (x, y, h * 0.3), 0.18, 0.14, M('trunk', 0x5a3e28, 0.9), seg=8)
    leaf = M('pine', color, 0.85)
    for k in range(4):
        z = h * (0.2 + k * 0.19)
        cone(S, (x, y, z), h * (0.32 - k * 0.06), h * 0.34, leaf, seg=10)


def mountain(S, x, y, r, h, color, snow=False):
    cone(S, (x, y, -0.5), r, h, M('mount', color, 0.95), seg=9)
    if snow:
        cone(S, (x, y, -0.5 + h * 0.72), r * 0.29, h * 0.29, M('snow', 0xf4f6fa, 0.6), seg=9)


def plant_pot(S, x, y, color=0xb05a3a, leaf=0x3f7a2e, s=1.0):
    lathe(S, (x, y, 0), [(0.18 * s, 0), (0.24 * s, 0.4 * s), (0.27 * s, 0.45 * s)], M('pot', color, 0.8), seg=12)
    S.sphere((x, y, 0.75 * s), 0.38 * s, M('leaf', leaf, 0.8), seg=10, rings=7)


def lantern(S, x, y, z, color=0xffb860, metal=0xb08a3a):
    S.cyl((x, y, z + 0.32), (x, y, z + 0.9), 0.008, 0.008, M('chain', 0x3a3a3a, 0.5, 0.8), seg=4)
    S.sphere((x, y, z + 0.15), 0.16, M('lamp_glow', color, 0.4, 0, color, 6.0), seg=10, rings=7, scale=(1, 1, 1.3))
    cone(S, (x, y, z + 0.28), 0.18, 0.12, M('brass', metal, 0.35, 0.8), seg=10)


def chair(S, x, y, rot=0.0, color=0x6a4a30, seat_h=0.46):
    m = M('chair', color, 0.7)
    c, s = math.cos(rot), math.sin(rot)
    def P(dx, dy):
        return (x + dx * c - dy * s, y + dx * s + dy * c)
    box(S, (*P(0, 0), seat_h), (0.46, 0.46, 0.05), m, rot)
    for dx, dy in ((-0.2, -0.2), (0.2, -0.2), (-0.2, 0.2), (0.2, 0.2)):
        box(S, (*P(dx, dy), seat_h / 2), (0.04, 0.04, seat_h), m, rot)
    box(S, (*P(0, 0.21), seat_h + 0.4), (0.46, 0.04, 0.8), m, rot)


def stool(S, x, y, h=0.45, color=0x6a4a30, r=0.2):
    m = M('stool', color, 0.7)
    S.cyl((x, y, h - 0.05), (x, y, h), r, r, m, seg=12)
    for k in range(3):
        a = math.tau * k / 3
        S.cyl((x + math.cos(a) * r * 0.7, y + math.sin(a) * r * 0.7, 0), (x + math.cos(a) * r * 0.6, y + math.sin(a) * r * 0.6, h - 0.05), 0.025, 0.025, m, seg=5)


def table(S, x, y, w=0.9, d=0.9, h=0.74, color=0x7a5232, round_=False):
    m = M('table', color, 0.6)
    if round_:
        S.cyl((x, y, h - 0.04), (x, y, h), w / 2, w / 2, m, seg=18)
        S.cyl((x, y, 0), (x, y, h), 0.04, 0.04, m, seg=6)
        S.cyl((x, y, 0), (x, y, 0.03), 0.25, 0.25, m, seg=12)
    else:
        box(S, (x, y, h - 0.02), (w, d, 0.05), m)
        for dx in (-w / 2 + 0.05, w / 2 - 0.05):
            for dy in (-d / 2 + 0.05, d / 2 - 0.05):
                box(S, (x + dx, y + dy, (h - 0.04) / 2), (0.05, 0.05, h - 0.04), m)


def flags_string(S, a, b, colors, n=14, sag=0.4, size=0.32):
    """Bunting / papel picado between two points."""
    a, b = Vector(a), Vector(b)
    for k in range(n):
        t0, t1 = k / n, (k + 0.8) / n
        p0 = a.lerp(b, t0) + Vector((0, 0, -math.sin(t0 * math.pi) * sag))
        p1 = a.lerp(b, t1) + Vector((0, 0, -math.sin(t1 * math.pi) * sag))
        m = M('flag', colors[k % len(colors)], 0.7, double=True)
        S.face([p0, p1, p1 + Vector((0, 0, -size)), p0 + Vector((0, 0, -size))], m)


def ground(S, w, d, color, border=None, tiles=None):
    """Plot floor; optional checker tiles (list of 2 colours, tile size)."""
    box(S, (0, 0, -0.1), (w, d, 0.2), M('plot', color, 0.92))
    if border:
        bm = M('plot_edge', border, 0.85)
        box(S, (0, -d / 2 + 0.1, 0.01), (w, 0.2, 0.04), bm)
    if tiles:
        (c1, c2), ts = tiles
        nx, ny = int(w / ts), int(d / ts)
        for i in range(nx):
            for j in range(ny):
                if (i + j) % 2:
                    box(S, (-w / 2 + (i + 0.5) * ts, -d / 2 + (j + 0.5) * ts, 0.003), (ts, ts, 0.006), M('tile', c2, 0.6))


# ---------- the racer rig ----------

LOOKS = {}   # id -> (female, skin, hair style, hair colour)

J = {
    'hips': (0, 0, 0.95), 'torso': (0, 0, 0.98), 'head': (0, 0, 1.47),
    'shR': (-0.215, 0, 1.40), 'shL': (0.215, 0, 1.40), 'elR': (-0.215, 0, 1.12), 'elL': (0.215, 0, 1.12),
    'thR': (-0.105, 0, 0.92), 'thL': (0.105, 0, 0.92), 'knR': (-0.105, 0, 0.5), 'knL': (0.105, 0, 0.5),
}
PARENT = {'torso': 'hips', 'head': 'torso', 'shR': 'torso', 'shL': 'torso', 'elR': 'shR', 'elL': 'shL',
          'thR': 'hips', 'thL': 'hips', 'knR': 'thR', 'knL': 'thL'}


class Rig:
    def __init__(self, cid, look, paint, accent, at=(0, 0, 0), yaw=0.0, outfit=None, clothes=None, mocap=None):
        female, skin_c, hair_style, hair_c = look
        self.clips = None
        self.base = Vector(at)
        self.yaw = yaw
        skin = M('skin', skin_c, 0.6)
        # Clothes: (top, bottom, sleeves 'long'|'short'|'none'); defaults to the race suit in the driver's colours.
        top_c, bottom_c, sleeves = clothes or (paint, paint, 'long')
        suit = M('top', top_c, 0.6)
        legs = M('bottom', bottom_c, 0.65)
        stripe = M('stripe', accent, 0.5) if not clothes else suit
        arm_up = skin if sleeves == 'none' else suit
        arm_lo = suit if sleeves == 'long' else skin
        hair = M('hair', hair_c, 0.7)
        boots = M('boots', 0x1c1e22, 0.6)
        white = M('patch', 0xf6f6f2, 0.5)
        eye = M('eye', 0x141414, 0.3)
        sh_w = 0.19 if female else 0.215
        j = dict(J)
        j['shR'] = (-sh_w, 0, 1.40); j['shL'] = (sh_w, 0, 1.40); j['elR'] = (-sh_w, 0, 1.12); j['elL'] = (sh_w, 0, 1.12)
        self.J = j
        self.parts = {}

        def build(name, fn):
            Mh = Mesh(f'{cid}_{name}')
            fn(Mh)
            ob = Mh.build(smooth_angle=55)
            p = PARENT.get(name)
            if p:
                ob.parent = self.parts[p]
                ob.location = Vector(j[name]) - Vector(j[p])
            else:
                ob.location = self.base + Vector(j[name])
                ob.rotation_euler = (0, 0, yaw)
            self.parts[name] = ob

        def hips(Mh):
            Mh.sphere((0, 0, -0.02), 0.17, legs, seg=12, rings=8, scale=(1.05, 0.8, 0.6))
            if outfit == 'skirt':
                Mh.cyl((0, 0, 0.02), (0, 0, -0.55), 0.18, 0.46, M('skirt', accent, 0.6, double=True), seg=18, caps=False)

        def torso(Mh):
            rows = []
            for k in range(7):
                t = k / 6
                z = t * 0.47
                w = (0.16 + 0.07 * t) if not female else (0.165 - 0.04 * math.sin(math.pi * t * 0.9) + 0.06 * t)
                rows.append([Vector((math.cos(a) * w, math.sin(a) * w * 0.72, z)) for a in [math.tau * i / 14 for i in range(14)]])
            Mh.grid(rows, suit, cap_end=True)
            Mh.cyl((0, 0, 0.45), (0, 0, 0.5), 0.11, 0.09, stripe, seg=12)
            if not clothes:
                for sx in (-1, 1):
                    Mh.box((sx * 0.205, 0, 0.22), (0.02, 0.06, 0.42), stripe)
                Mh.box((0.08, -0.155, 0.32), (0.09, 0.012, 0.06), white)

        def head(Mh):
            Mh.cyl((0, 0, -0.02), (0, 0, 0.08), 0.055, 0.055, skin, seg=8)
            hc = Vector((0, -0.01, 0.21))
            Mh.sphere(hc, 0.15, skin, seg=16, rings=12, scale=(0.92, 0.98, 1.08))
            for sx in (-1, 1):
                Mh.sphere(hc + Vector((sx * 0.055, -0.128, 0.02)), 0.022, eye, seg=8, rings=5, scale=(0.8, 0.5, 1.2))
                Mh.box(hc + Vector((sx * 0.055, -0.135, 0.07)), (0.05, 0.01, 0.012), hair)
                Mh.sphere(hc + Vector((sx * 0.14, 0, 0.0)), 0.03, skin, seg=6, rings=4, scale=(0.5, 1, 1.4))
            Mh.sphere(hc + Vector((0, -0.145, -0.02)), 0.022, skin, seg=6, rings=4, scale=(0.8, 1, 1))
            Mh.box(hc + Vector((0, -0.135, -0.07)), (0.05, 0.01, 0.012), M('mouth', 0x8a3a3a, 0.5))
            hair_mesh(Mh, hair, hc, hair_style)

        def upper_arm(Mh):
            Mh.sphere((0, 0, 0), 0.075, suit if sleeves != 'none' else skin, seg=8, rings=6)
            Mh.cyl((0, 0, 0), (0, 0, -0.28), 0.06, 0.052, arm_up, seg=8)
            if sleeves == 'short':
                Mh.cyl((0, 0, 0.02), (0, 0, -0.13), 0.068, 0.064, suit, seg=8)

        def forearm(Mh):
            Mh.cyl((0, 0, 0), (0, 0, -0.2), 0.052, 0.046, arm_lo, seg=8)
            Mh.cyl((0, 0, -0.18), (0, 0, -0.245), 0.045, 0.04, skin, seg=8)
            Mh.sphere((0, 0, -0.29), 0.052, skin, seg=8, rings=6, scale=(0.8, 1.0, 1.15))

        def thigh(Mh):
            Mh.cyl((0, 0, 0), (0, 0, -0.42), 0.1, 0.085, legs, seg=10)

        def shin(Mh):
            Mh.cyl((0, 0, 0), (0, 0, -0.38), 0.083, 0.07, legs, seg=10)
            Mh.sphere((0, -0.05, -0.42), 0.09, boots, seg=10, rings=6, scale=(0.9, 1.5, 0.75))

        build('hips', hips)
        build('torso', torso)
        build('head', head)
        for s in ('R', 'L'):
            build('sh' + s, upper_arm)
            # Shoulders twist first (z) so a twisted arm turns the elbow hinge with it.
            self.parts['sh' + s].rotation_mode = 'ZXY'
            build('el' + s, forearm)
            build('th' + s, thigh)
            build('kn' + s, shin)

    def hand(self, side='R'):
        """(object, local offset) of the palm for attaching props."""
        return self.parts['el' + side], Vector((0, 0, -0.3))

    def attach(self, ob, side='R', offset=(0, 0, 0)):
        p, o = self.hand(side)
        ob.parent = p
        ob.location = o + Vector(offset)

    def pose(self, d):
        """d: {part: (rx, ry, rz) degrees}, plus 'root': ((dx, dy, dz), (rx, ry, rz))."""
        for name, ob in self.parts.items():
            if name == 'hips':
                loc, rot = d.get('root', ((0, 0, 0), (0, 0, 0)))
                ob.location = self.base + Vector(self.J['hips']) + Vector(loc)
                ob.rotation_euler = (math.radians(rot[0]), math.radians(rot[1]), self.yaw + math.radians(rot[2]))
            else:
                r = d.get(name, (0, 0, 0))
                ob.rotation_euler = tuple(math.radians(v) for v in r)


class HumanRig(Rig):
    """A MakeHuman person (human.py / people.py) driven by the same joint pivots and poses as Rig.

    The vignettes still pose the eleven joint empties in `parts` (identical hierarchy and pose convention);
    the person's game-engine skeleton copies them through helper empties, and bake_bones() turns that into
    keyframes on the skeleton before export."""

    # bone, joint part, how much of the part's motion it takes (spine and neck share the bend)
    FOLLOW = [('pelvis', 'hips', 1.0), ('spine_01', 'torso', 0.35), ('spine_02', 'torso', 0.7), ('spine_03', 'torso', 1.0),
              ('neck_01', 'head', 0.5), ('head', 'head', 1.0)] + [
        (f'{b}_{s.lower()}', f'{p}{s}', 1.0) for s in 'RL' for b, p in (('upperarm', 'sh'), ('lowerarm', 'el'), ('thigh', 'th'), ('calf', 'kn'))]

    def __init__(self, cid, look, paint, accent, at=(0, 0, 0), yaw=0.0, outfit=None, clothes=None, mocap=None):
        import human
        import mocap as _mocap
        import people
        # Motion capture [(library, clip, repeats)] replaces the joint choreography when the clips are installed.
        self.clips = mocap if mocap and _mocap.available() else None
        self.base = Vector(at)
        self.yaw = yaw
        arm, self.meshes = human.make_human(cid, people.HUMANS[cid])
        self.arm = arm
        vl = bpy.context.view_layer
        # MakeHuman stands in an A-pose; Rig's rest has the arms hanging straight down.
        for s in 'lr':
            sx = 1 if s == 'l' else -1
            ua, la = arm.pose.bones[f'upperarm_{s}'], arm.pose.bones[f'lowerarm_{s}']
            B1 = ua.bone.matrix_local.to_3x3()
            r1 = (ua.bone.tail_local - ua.bone.head_local).rotation_difference(Vector((0.04 * sx, 0.02, -1))).to_matrix()
            ua.rotation_mode = la.rotation_mode = 'QUATERNION'
            ua.rotation_quaternion = (B1.inverted() @ r1 @ B1).to_quaternion()
            B2 = la.bone.matrix_local.to_3x3()
            u = r1 @ (la.bone.tail_local - la.bone.head_local)
            r2 = u.rotation_difference(Vector((0.02 * sx, -0.06, -1))).to_matrix()
            la.rotation_quaternion = (B2.inverted() @ r1.inverted() @ r2 @ r1 @ B2).to_quaternion()
            # Relaxed fingers.
            for f in ('index', 'middle', 'ring', 'pinky'):
                for k in (1, 2, 3):
                    pb = arm.pose.bones[f'{f}_0{k}_{s}']
                    pb.rotation_mode = 'XYZ'
                    pb.rotation_euler = (0, 0, math.radians(18 + 6 * k) * (1 if s == 'l' else -1))
        vl.update()
        P = arm.pose.bones
        head = lambda b: Vector(P[b].head)
        j = {'hips': head('pelvis'), 'torso': head('spine_01'), 'head': head('neck_01')}
        for s, b in (('R', 'r'), ('L', 'l')):
            j['sh' + s], j['el' + s] = head(f'upperarm_{b}'), head(f'lowerarm_{b}')
            j['th' + s], j['kn' + s] = head(f'thigh_{b}'), head(f'calf_{b}')
        self.J = {k: tuple(v) for k, v in j.items()}
        # Palm centre relative to the elbow, for props held in the hand.
        self.palm = {}
        for s, b in (('R', 'r'), ('L', 'l')):
            fore = (Vector(P[f'hand_{b}'].head) - j['el' + s]).normalized()
            self.palm[s] = Vector(P[f'hand_{b}'].head) + fore * 0.075 - j['el' + s]
        self.parts = {}
        for name in ('hips', 'torso', 'head', 'shR', 'elR', 'thR', 'knR', 'shL', 'elL', 'thL', 'knL'):
            e = bpy.data.objects.new(f'{cid}_{name}', None)
            e.empty_display_size = 0.05
            bpy.context.scene.collection.objects.link(e)
            p = PARENT.get(name)
            if p:
                e.parent = self.parts[p]
                e.location = Vector(self.J[name]) - Vector(self.J[p])
            else:
                e.location = self.base + Vector(self.J['hips'])
                e.rotation_euler = (0, 0, yaw)
            if name.startswith('sh'):
                e.rotation_mode = 'ZXY'
            self.parts[name] = e
        # The skeleton stands where the parts are: rotate about the hips pivot like Rig does.
        from mathutils import Matrix
        hip = Vector(self.J['hips'])
        arm.matrix_world = Matrix.Translation(self.base + hip) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Translation(-hip)
        vl.update()
        self.helpers = []
        for bone, part, infl in self.FOLLOW:
            h = bpy.data.objects.new(f'{cid}_{bone}_follow', None)
            h.empty_display_size = 0.02
            bpy.context.scene.collection.objects.link(h)
            h.parent = self.parts[part]
            h.matrix_world = arm.matrix_world @ P[bone].matrix
            c = P[bone].constraints.new('COPY_TRANSFORMS')
            c.target = h
            c.influence = infl
            self.helpers.append(h)
        vl.update()

    def hand(self, side='R'):
        return self.parts['el' + side], self.palm[side].copy()

    def attach(self, ob, side='R', offset=(0, 0, 0)):
        if not self.clips:
            return Rig.attach(self, ob, side, offset)
        # Motion capture drives the skeleton directly: carry the prop on the hand bone, same grip as Rig's.
        from mathutils import Matrix
        bpy.context.view_layer.update()
        world = self.parts['el' + side].matrix_world @ Matrix.Translation(self.palm[side] + Vector(offset))
        bone = 'hand_' + side.lower()
        pb = self.arm.pose.bones[bone]
        ob.parent = self.arm
        ob.parent_type = 'BONE'
        ob.parent_bone = bone
        ob.location = (0, 0, 0)
        bone_world = self.arm.matrix_world @ pb.matrix @ Matrix.Translation((0, pb.bone.length, 0))
        ob.matrix_parent_inverse = bone_world.inverted() @ world

    def pose(self, d):
        # Poses that drop the hips (sitting, crouching) were tuned for Rig's 0.92 m hip joints: keep the same seat height.
        loc, rot = d.get('root', ((0, 0, 0), (0, 0, 0)))
        if loc[2] < -0.1:
            d = dict(d, root=((loc[0], loc[1], loc[2] + J['thR'][2] - self.J['thR'][2]), rot))
        Rig.pose(self, d)

    def bake_bones(self, frames):
        """Bake the constrained skeleton to keyframes (visual transforms) and drop the helper empties.
        With motion capture, the clips are retargeted onto the skeleton instead."""
        vl = bpy.context.view_layer
        if self.clips:
            import mocap
            for pb in self.arm.pose.bones:
                for c in list(pb.constraints):
                    pb.constraints.remove(c)
            for h in self.helpers:
                bpy.data.objects.remove(h)
            self.helpers = []
            mocap.retarget(self.arm, self.clips, (frames[0], frames[1]), f'{self.arm.name}_mocap')
            return
        for o in vl.objects:
            o.select_set(False)
        self.arm.select_set(True)
        vl.objects.active = self.arm
        bpy.ops.object.mode_set(mode='POSE')
        bpy.ops.pose.select_all(action='SELECT')
        bpy.ops.nla.bake(frame_start=frames[0], frame_end=frames[1], step=frames[2], only_selected=True, visual_keying=True,
                         clear_constraints=True, use_current_action=True, bake_types={'POSE'})
        bpy.ops.object.mode_set(mode='OBJECT')
        for h in self.helpers:
            bpy.data.objects.remove(h)
        self.helpers = []


def hair_mesh(Mh, hair, head, style):
    top = head + Vector((0, 0.01, 0.03))
    if style in ('short', 'quiff', 'slick', 'spiky', 'buzz', 'bob', 'long', 'ponytail', 'bun', 'braids', 'locs'):
        thick = 0.163 if style != 'buzz' else 0.153
        Mh.sphere(top, thick, hair, seg=16, rings=10, scale=(0.95, 1.0, 1.0), half=True)
        Mh.sphere(top + Vector((0, 0.03, -0.04)), thick * 0.98, hair, seg=14, rings=8, scale=(0.95, 0.9, 0.8))
    if style == 'quiff':
        Mh.sphere(top + Vector((0, -0.08, 0.13)), 0.08, hair, seg=10, rings=6, scale=(1.4, 1.0, 0.7))
    if style == 'spiky':
        for k in range(7):
            a = math.tau * k / 7
            Mh.cyl(top + Vector((math.cos(a) * 0.08, math.sin(a) * 0.08, 0.1)), top + Vector((math.cos(a) * 0.14, math.sin(a) * 0.14, 0.22)), 0.04, 0.005, hair, seg=5)
    if style == 'slick':
        Mh.sphere(top + Vector((0, 0.06, 0.06)), 0.15, hair, seg=12, rings=8, scale=(0.95, 1.0, 0.75))
    if style in ('curly', 'afro'):
        r = 0.13 if style == 'curly' else 0.16
        for k in range(14):
            a = math.tau * k / 14
            for zz in (0.05, 0.13):
                Mh.sphere(top + Vector((math.cos(a) * r, math.sin(a) * r + 0.02, zz)), 0.06 if style == 'curly' else 0.075, hair, seg=7, rings=5)
        Mh.sphere(top + Vector((0, 0.01, 0.15)), 0.12 if style == 'curly' else 0.15, hair, seg=10, rings=6)
    if style == 'bob':
        Mh.cyl(top + Vector((0, 0.02, 0.02)), top + Vector((0, 0.03, -0.17)), 0.168, 0.175, hair, seg=16)
    if style == 'long':
        Mh.cyl(top + Vector((0, 0.04, 0.0)), top + Vector((0, 0.07, -0.42)), 0.16, 0.13, hair, seg=14)
    if style == 'ponytail':
        Mh.sphere(top + Vector((0, 0.16, 0.0)), 0.05, hair, seg=8, rings=6)
        Mh.cyl(top + Vector((0, 0.18, -0.02)), top + Vector((0, 0.24, -0.32)), 0.05, 0.02, hair, seg=8)
    if style == 'bun':
        Mh.sphere(top + Vector((0, 0.1, 0.14)), 0.08, hair, seg=10, rings=6)
    if style == 'braids':
        for sx in (-1, 1):
            for k in range(6):
                Mh.sphere(top + Vector((sx * 0.13, 0.08, -0.05 - k * 0.06)), 0.035, hair, seg=6, rings=4)
    if style == 'locs':
        for k in range(12):
            a = math.pi * 0.15 + math.pi * 1.7 * k / 11
            p0 = top + Vector((math.cos(a) * 0.14, math.sin(a) * 0.12 + 0.03, 0.0))
            Mh.cyl(p0, p0 + Vector((math.cos(a) * 0.04, math.sin(a) * 0.04 + 0.02, -0.3)), 0.028, 0.022, hair, seg=5)


# ---------- animation ----------

def osc(p, a, b, k=1.0, ph=0.0):
    """Smooth back-and-forth between a and b, k cycles per loop."""
    return a + (b - a) * (0.5 - 0.5 * math.cos(math.tau * (k * p + ph)))


def sn(p, k=1.0, ph=0.0):
    return math.sin(math.tau * (k * p + ph))


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def window(p, a, b):
    """0 before a, ramps 0->1 between a and b."""
    return ease((p - a) / max(b - a, 1e-6))


def bake(fn, objects):
    """Keyframe fn(p) for p in [0, 1] over the loop on the given objects (location, rotation, scale)."""
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 0, LOOP
    for f in range(0, LOOP + 1, STEP):
        fn(f / LOOP)
        for ob in objects:
            ob.keyframe_insert('location', frame=f)
            ob.keyframe_insert('rotation_euler', frame=f)
            ob.keyframe_insert('scale', frame=f)
    for ob in objects:
        if ob.animation_data and ob.animation_data.action:
            for fc in ob.animation_data.action.fcurves:
                for kp in fc.keyframe_points:
                    kp.interpolation = 'LINEAR'
    fn(0.25)


def piece(name, build, at=(0, 0, 0), parent=None):
    """A separately animated prop: geometry built around its pivot (local origin), placed at `at`."""
    Mh = Mesh(name)
    build(Mh)
    ob = Mh.build(smooth_angle=50)
    ob.parent = parent
    ob.location = Vector(at)
    return ob


def import_glb(path, at, scale=1.0, rot_z=0.0):
    """Bring a hero landmark model in as scenery (glTF Y-up -> Blender Z-up handled by the importer)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    for r in roots:
        r.location = Vector(at)
        r.scale = (scale, scale, scale)
        r.rotation_euler = (r.rotation_euler[0], r.rotation_euler[1], rot_z)
    return new


def lin3(h):
    return lin(h)[:3]
