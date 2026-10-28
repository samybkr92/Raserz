"""MakeHuman characters in Blender, straight from the CC0 MakeHuman data (no add-on code).

Builds a rigged, textured person: the hm08 base mesh morphed by the macro targets (gender, age, muscle,
weight, height, proportions, ethnicity), a proxy body fitted on it, clothes / hair / eyes / brows fitted
with their .mhclo files, the 53-bone game-engine skeleton placed on the joint helpers, and the CC0 skin
weights carried over to every fitted mesh. Textures are scaled down and recoloured for the game.

Data (see tools/fetch_makehuman.sh): MH_DIR/mpfb/data (base mesh, targets, rigs) and MH_DIR/assets
(the CC0 asset packs: skins, proxymeshes, clothes, hair, eyes, eyebrows, eyelashes).
"""
import gzip
import json
import os

import bpy
import numpy as np
from mathutils import Vector

MH = os.environ.get('MH_DIR', '/root/mh')
DATA = os.path.join(MH, 'mpfb', 'data')
ASSETS = os.path.join(MH, 'assets')

_cache = {}


def _base():
    if 'base' not in _cache:
        co = []
        with open(os.path.join(DATA, '3dobjs', 'base.obj')) as f:
            for line in f:
                if line.startswith('v '):
                    co.append([float(x) for x in line.split()[1:4]])
        _cache['base'] = np.array(co, dtype=np.float64)
        _cache['groups'] = json.load(open(os.path.join(DATA, 'mesh_metadata', 'basemesh_vertex_groups.json')))
    return _cache['base']


def _group(name):
    _base()
    idx = []
    for a, b in _cache['groups'][name]:
        idx.extend(range(a, b + 1))
    return np.array(idx)


def _target(rel):
    if rel not in _cache:
        path = os.path.join(DATA, 'targets', rel + '.target.gz')
        rows = []
        with gzip.open(path, 'rt') as f:
            for line in f:
                p = line.split()
                if len(p) == 4 and not line.startswith('#'):
                    rows.append(p)
        a = np.array(rows, dtype=np.float64).reshape(-1, 4)
        _cache[rel] = (a[:, 0].astype(np.int64), a[:, 1:4])
    return _cache[rel]


def _between(v, stops):
    """[(name, weight)] for value v on a piecewise-linear scale of (name, position) stops."""
    for (n0, p0), (n1, p1) in zip(stops, stops[1:]):
        if v <= p1 + 1e-9:
            t = min(1.0, max(0.0, (v - p0) / (p1 - p0)))
            return [(n, w) for n, w in ((n0, 1 - t), (n1, t)) if w > 1e-6]
    return [(stops[-1][0], 1.0)]


def macro_weights(gender=1.0, age=0.5, muscle=0.5, weight=0.5, height=0.5, proportions=0.5, race=None):
    """MakeHuman's macro modifier: which macrodetail targets to blend, and how much."""
    race = race or {'caucasian': 1.0}
    G = _between(gender, [('female', 0.0), ('male', 1.0)])
    A = _between(age, [('baby', 0.0), ('child', 0.1875), ('young', 0.5), ('old', 1.0)])
    Mu = _between(muscle, [('minmuscle', 0.0), ('averagemuscle', 0.5), ('maxmuscle', 1.0)])
    W = _between(weight, [('minweight', 0.0), ('averageweight', 0.5), ('maxweight', 1.0)])
    out = []
    for g, gw in G:
        for a, aw in A:
            for r, rw in race.items():
                if rw > 0:
                    out.append((f'macrodetails/{r}-{g}-{a}', rw * gw * aw))
            for m, mw in Mu:
                for w, ww in W:
                    base = gw * aw * mw * ww
                    out.append((f'macrodetails/universal-{g}-{a}-{m}-{w}', base))
                    if height != 0.5:
                        hn = 'maxheight' if height > 0.5 else 'minheight'
                        out.append((f'macrodetails/height/{g}-{a}-{m}-{w}-{hn}', base * abs(height - 0.5) * 2))
                    if proportions != 0.5:
                        pn = 'idealproportions' if proportions > 0.5 else 'uncommonproportions'
                        out.append((f'macrodetails/proportions/{g}-{a}-{m}-{w}-{pn}', base * abs(proportions - 0.5) * 2))
    return [(t, w) for t, w in out if w > 1e-6]


def morph(spec):
    """Base mesh coordinates (MakeHuman units, Y up) after the macro and detail targets."""
    co = _base().copy()
    tw = macro_weights(spec.get('gender', 1.0), spec.get('age', 0.5), spec.get('muscle', 0.5), spec.get('weight', 0.5),
                       spec.get('height', 0.5), spec.get('proportions', 0.5), spec.get('race'))
    tw += list(spec.get('targets', {}).items())
    for rel, w in tw:
        idx, d = _target(rel)
        co[idx] += d * w
    return co


def to_blender(co):
    """MakeHuman decimetres, Y up, facing +Z  ->  Blender metres, Z up, facing -Y."""
    return np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1) * 0.1


# ---------- assets ----------

def _find(kind, name, ext):
    d = os.path.join(ASSETS, kind, name)
    for f in os.listdir(d):
        if f.endswith(ext):
            return os.path.join(d, f)
    raise FileNotFoundError(f'{kind}/{name}/*{ext}')


def read_obj(path):
    v, vt, faces = [], [], []
    with open(path) as f:
        for line in f:
            if line.startswith('v '):
                v.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('vt '):
                vt.append([float(x) for x in line.split()[1:3]])
            elif line.startswith('f '):
                fv, ft = [], []
                for c in line.split()[1:]:
                    p = c.split('/')
                    fv.append(int(p[0]) - 1)
                    ft.append(int(p[1]) - 1 if len(p) > 1 and p[1] else -1)
                faces.append((fv, ft))
    return np.array(v), np.array(vt) if vt else None, faces


def read_mhclo(path):
    """Fitting data of a .mhclo / .proxy: reference vertices, weights, offsets, scale refs, deleted body verts."""
    info = {'scale': {}, 'delete': set(), 'dir': os.path.dirname(path)}
    refs, wts, offs = [], [], []
    mode = None
    with open(path) as f:
        for line in f:
            line = line.split('#')[0].strip()
            if not line:
                continue
            w = line.split()
            if mode == 'verts' and w[0].lstrip('-').replace('.', '', 1).isdigit():
                if len(w) == 1:
                    refs.append((int(w[0]), 0, 0)); wts.append((1.0, 0.0, 0.0)); offs.append((0.0, 0.0, 0.0))
                else:
                    refs.append(tuple(int(x) for x in w[0:3])); wts.append(tuple(float(x) for x in w[3:6]))
                    offs.append(tuple(float(x) for x in w[6:9]))
                continue
            if mode == 'delete' and (w[0].isdigit() or w[0] == '-'):
                k = 0
                while k < len(w):
                    if k + 2 < len(w) and w[k + 1] == '-':
                        info['delete'].update(range(int(w[k]), int(w[k + 2]) + 1)); k += 3
                    else:
                        info['delete'].add(int(w[k])); k += 1
                continue
            # Keyword lines (material, weights file...) can sit between 'verts' and its data: keep the mode.
            if w[0] == 'verts':
                mode = 'verts'
            elif w[0] == 'delete_verts':
                mode = 'delete'
            elif w[0] in ('x_scale', 'y_scale', 'z_scale'):
                info['scale']['xyz'.index(w[0][0])] = (int(w[1]), int(w[2]), float(w[3]))
            elif w[0] in ('obj_file', 'material', 'name'):
                info[w[0]] = ' '.join(w[1:])
    info['refs'] = np.array(refs, dtype=np.int64)
    info['wts'] = np.array(wts)
    info['offs'] = np.array(offs)
    return info


def fit(clo, co):
    """Fitted vertex positions (MakeHuman units) of a proxy / clothes on the morphed base mesh."""
    s = np.ones(3)
    for ax, (a, b, den) in clo['scale'].items():
        s[ax] = abs(co[a, ax] - co[b, ax]) / den
    r, w = clo['refs'], clo['wts']
    return co[r[:, 0]] * w[:, 0:1] + co[r[:, 1]] * w[:, 1:2] + co[r[:, 2]] * w[:, 2:3] + clo['offs'] * s


def read_mhmat(path):
    m = {'dir': os.path.dirname(path)}
    with open(path) as f:
        for line in f:
            w = line.split('#')[0].split()
            if len(w) >= 2:
                m[w[0]] = ' '.join(w[1:])
    return m


# ---------- textures & materials ----------

def _srgb(hexc):
    return np.array([((hexc >> 16) & 255) / 255, ((hexc >> 8) & 255) / 255, (hexc & 255) / 255])


def texture(path, size, tint=None, strength=1.0, uvs=None):
    """Load, scale down and optionally recolour (mean colour -> tint, keeping the texture's shading).
    uvs: the mesh's UV coordinates, so the mean colour only counts texels the mesh actually uses."""
    key = (path, size, tint, strength)
    if key in _cache:
        try:
            _cache[key].name  # still alive (scenes are reset between builds)
            return _cache[key]
        except ReferenceError:
            pass
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    if max(w, h) > size:
        img.scale(size, max(1, round(size * h / w)))
    if tint is not None:
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        rgb = px[:, :3]
        if uvs is not None and len(uvs):
            ix = np.clip((uvs[:, 0] % 1.0) * w, 0, w - 1).astype(int) + np.clip((uvs[:, 1] % 1.0) * h, 0, h - 1).astype(int) * w
            ix = ix[px[ix, 3] > 0.5] if (px[ix, 3] > 0.5).any() else ix
            sample = rgb[ix]
        else:
            a = px[:, 3] > 0.5
            sample = rgb[a] if a.any() else rgb
        mean = np.clip(sample.mean(0), 1e-3, None)
        # Byte images keep their sRGB values in .pixels, like the tint.
        target = _srgb(tint)
        gain = 1 + (target / mean - 1) * strength
        rgb *= gain.astype(np.float32)
        np.clip(rgb, 0, 1, out=rgb)
        px[:, :3] = rgb
        img.pixels.foreach_set(px.ravel())
    img.pack()
    _cache[key] = img
    return img


def material(name, img=None, color=(1, 1, 1), rough=0.6, alpha=False, sheen=0.0, spec=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Specular IOR Level'].default_value = spec
    if img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha:
            nt.links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
    if alpha:
        m.blend_method = 'CLIP'
        m.alpha_threshold = 0.45
    m.use_backface_culling = not alpha
    return m


# ---------- mesh building ----------

def build_mesh(name, verts_bl, faces, uvs, mat, keep=None):
    """Mesh from fitted vertices; returns (object, indices of the source vertices it kept).
    keep: boolean mask of vertices to keep (faces touching the others are dropped, unused vertices removed)."""
    used = np.arange(len(verts_bl))
    if keep is not None:
        faces = [(fv, ft) for fv, ft in faces if all(keep[i] for i in fv)]
        used = np.unique(np.array([i for fv, _ in faces for i in fv]))
        remap = np.full(len(verts_bl), -1)
        remap[used] = np.arange(len(used))
        faces = [([int(remap[i]) for i in fv], ft) for fv, ft in faces]
        verts_bl = verts_bl[used]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in verts_bl], [], [fv for fv, _ in faces])
    if uvs is not None:
        layer = me.uv_layers.new(name='UVMap')
        flat = []
        for fv, ft in faces:
            for t in ft:
                flat.extend(uvs[t] if t >= 0 else (0.0, 0.0))
        layer.data.foreach_set('uv', flat)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob, used


def _weights_matrix(bones):
    """Dense (base verts x bones) skin weights of the game-engine rig."""
    key = ('W', tuple(bones))
    if key not in _cache:
        n = len(_base())
        W = np.zeros((n, len(bones)), dtype=np.float32)
        data = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'weights.game_engine.json')))['weights']
        for j, b in enumerate(bones):
            for vi, w in data.get(b, []):
                W[vi, j] = w
        _cache[key] = W
    return _cache[key]


def skin(ob, clo, bones, used, limit=4):
    """Vertex groups for a fitted mesh: blended from its reference vertices' weights."""
    W = _weights_matrix(bones)
    r, w = clo['refs'][used], clo['wts'][used].astype(np.float32)
    Wv = W[r[:, 0]] * w[:, 0:1] + W[r[:, 1]] * w[:, 1:2] + W[r[:, 2]] * w[:, 2:3]
    Wv = np.clip(Wv, 0, None)
    if limit:
        cut = np.sort(Wv, 1)[:, -limit][:, None]
        Wv[Wv < cut] = 0
    Wv[Wv < 0.01] = 0
    tot = Wv.sum(1, keepdims=True)
    tot[tot == 0] = 1
    Wv /= tot
    for j, b in enumerate(bones):
        col = Wv[:, j]
        nz = np.nonzero(col)[0]
        if len(nz) == 0:
            continue
        vg = ob.vertex_groups.new(name=b)
        for i in nz:
            vg.add([int(i)], float(col[i]), 'REPLACE')


# ---------- skeleton ----------

def _joint(spec, co):
    if spec['strategy'] == 'CUBE':
        return co[_group(spec['cube_name'])].mean(0)
    if spec['strategy'] == 'MEAN':
        return co[np.array(spec['vertex_indices'])].mean(0)
    return co[spec['vertex_index']]


def skeleton(name, co_mh, shift):
    rig = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'rig.game_engine.json')))
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    pts = {}
    for b, s in rig.items():
        hd = to_blender(_joint(s['head'], co_mh)[None])[0] - shift
        tl = to_blender(_joint(s['tail'], co_mh)[None])[0] - shift
        eb = arm.edit_bones.new(b)
        eb.head, eb.tail = Vector(hd), Vector(tl)
        eb.roll = s['roll']
        pts[b] = (hd, tl)
    for b, s in rig.items():
        if s['parent']:
            arm.edit_bones[b].parent = arm.edit_bones[s['parent']]
            arm.edit_bones[b].use_connect = s['use_connect']
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob, list(rig.keys())


# ---------- a person ----------

SKIN_SIZE, CLOTH_SIZE, HAIR_SIZE = 1024, 512, 512
BUDGET = {'clothes': 4000, 'hair': 4000, 'shoes': 1600}   # max triangles per mesh


def make_human(name, spec):
    """Build a person at the origin facing -Y with feet on z=0. Returns (armature, [meshes]).

    spec: gender, age, muscle, weight, height, proportions (0..1 MakeHuman macros), race {african/asian/caucasian},
    targets {rel: w}, proxy ('male_generic'), skin (name, tone hex|None), eyes, eyebrows, eyelashes,
    hair (name, colour hex|None), clothes [(name, tint hex|None, strength)].
    """
    co = morph(spec)
    female = spec.get('gender', 1.0) < 0.5
    parts = []  # (mesh name, clo, material, uvs, faces, kind)

    def add(kind, folder, ext, mat_for, nm=None):
        """mat_for(uvs) -> material: the textures are tinted from the texels this mesh uses."""
        clo = read_mhclo(_find(kind, folder, ext))
        v, vt, faces = read_obj(os.path.join(clo['dir'], clo['obj_file']))
        assert len(v) == len(clo['refs']), (folder, len(v), len(clo['refs']))
        parts.append((nm or folder, clo, mat_for(vt), vt, faces, kind))
        return clo

    def tex(mat, key, size, tint=None, strength=1.0):
        return lambda vt: texture(os.path.join(mat['dir'], mat[key]), size, tint, strength, vt) if key in mat else None

    # Body (proxy topology, skin texture recoloured to the requested tone).
    sk_name, tone = spec.get('skin', ('young_caucasian_male', None))
    sm = read_mhmat(_find('skins', sk_name, '.mhmat'))
    skin_tex = tex(sm, 'diffuseTexture', SKIN_SIZE, tone, 0.85)
    add('proxymeshes', spec.get('proxy', 'female_generic' if female else 'male_generic'), '.proxy',
        lambda vt: material(f'{name}_skin', skin_tex(vt), rough=0.55, spec=0.35), 'body')

    em = read_mhmat(os.path.join(ASSETS, 'eyes', 'materials', spec.get('eyes', 'brown') + '.mhmat'))
    eye_tex = tex(em, 'diffuseTexture', 256)
    add('eyes', 'low-poly', '.mhclo', lambda vt: material(f'{name}_eyes', eye_tex(vt), rough=0.15, spec=0.6), 'eyes')
    for kind, nm in (('eyebrows', spec.get('eyebrows', 'eyebrow001')), ('eyelashes', spec.get('eyelashes', 'eyelashes01'))):
        mm = read_mhmat(_find(kind, nm, '.mhmat'))
        t = tex(mm, 'diffuseTexture', 256, spec.get('hair', (None, None))[1] if kind == 'eyebrows' else 0x141010, 0.9)
        add(kind, nm, '.mhclo', lambda vt, t=t, kind=kind: material(f'{name}_{kind}', t(vt), alpha=True, rough=0.8, spec=0.1), kind)
    hair_name, hair_c = spec.get('hair', (None, None))
    if hair_name:
        hm = read_mhmat(_find('hair', hair_name, '.mhmat'))
        t = tex(hm, 'diffuseTexture', HAIR_SIZE, hair_c, 0.9)
        add('hair', hair_name, '.mhclo', lambda vt: material(f'{name}_hair', t(vt), alpha=True, rough=0.72, spec=0.18), 'hair')
    deleted = set()
    for cl in spec.get('clothes', []):
        cl = [cl] if isinstance(cl, str) else list(cl)
        cname, tint, strength = (cl + [None, 1.0][len(cl) - 1:])[:3]
        cm = read_mhmat(_find('clothes', cname, '.mhmat'))
        t = tex(cm, 'diffuseTexture', CLOTH_SIZE, tint, strength)
        a = cm.get('transparent', 'False') == 'True'
        clo = add('clothes', cname, '.mhclo', lambda vt, t=t, cname=cname, a=a: material(f'{name}_{cname}', t(vt), rough=0.75, alpha=a, spec=0.2))
        deleted |= clo['delete']

    # Fit everything, then stand the person on z=0 centred on the ground joint.
    fitted = [to_blender(fit(clo, co)) for _, clo, *_ in parts]
    g = to_blender(co[_group('joint-ground')].mean(0)[None])[0]
    zmin = min(f[:, 2].min() for f in fitted)
    shift = np.array([g[0], g[1], zmin])
    arm, bones = skeleton(f'{name}_rig', co, shift)
    meshes = []
    for (nm, clo, mat, vt, faces, kind), pts in zip(parts, fitted):
        keep = None
        if kind == 'proxymeshes' and deleted:
            # Hide body under clothes: a proxy vertex goes when its main reference vertex is deleted.
            main = clo['refs'][np.arange(len(clo['refs'])), np.argmax(clo['wts'], 1)]
            keep = np.array([m not in deleted for m in main])
        ob, used = build_mesh(f'{name}_{nm}', pts - shift, faces, vt, mat, keep)
        skin(ob, clo, bones, used)
        budget = BUDGET.get(kind)
        if kind == 'clothes' and any(k in nm for k in ('shoe', 'boot', 'flats')):
            budget = BUDGET['shoes']
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        if budget and tris > budget:
            # Some community clothes are film-res; collapse them to a game budget (weights and UVs carry over).
            dec = ob.modifiers.new('lod', 'DECIMATE')
            dec.ratio = budget / tris
            with bpy.context.temp_override(object=ob, active_object=ob):
                bpy.ops.object.modifier_apply(modifier='lod')
        ob.parent = arm
        mod = ob.modifiers.new('rig', 'ARMATURE')
        mod.object = arm
        meshes.append(ob)
    return arm, meshes
