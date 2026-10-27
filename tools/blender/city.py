"""Real buildings of a city, rebuilt in Blender from their real footprints and heights and dressed with
the city's facade kit (tools/blender/facades.py), exported as public/models/city/<id>.glb.

Every wall is cut into bays × storeys; each cell maps to one atlas tile (window with shutters, balcony,
arcade, shopfront...). Facades that face the circuit get shops, arcades and balconies at street level
and a 3D cornice; the rest get plainer bays. Roofs are flat terraces with a parapet.

Usage: blender -b --python tools/blender/city.py -- city [city...]
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(__file__))
from kit import ATLAS_COLS, ATLAS_ROWS, BAY, DOMES, FACADE_TILES, GROUND, LANDMARK_CLEAR, ROOFS, STOREY, STYLES  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
argv = sys.argv[sys.argv.index('--') + 1:]
RUNOFF = 6.5
TILE = {v: k for k, v in FACADE_TILES.items()}

def lin3(hexv):
    out = []
    for k in (16, 8, 0):
        c = ((hexv >> k) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def load_track(tid):
    txt = open(os.path.join(ROOT, 'src', 'data', 'realTracks.ts')).read()
    data = json.loads(txt[txt.index('/*DATA*/') + 8: txt.rindex('/*END*/')])
    return data[tid]


def dem_sampler(m):
    E, N, warp, h = m['terrain']['extent'], m['terrain']['n'], m['terrain']['warp'], m['terrain']['h']

    def g(v):
        a = min(abs(v) / (E / 2), 1)
        return ((math.copysign(a ** (1 / warp), v) + 1) / 2) * (N - 1)

    def at(x, z):
        fi, fj = g(x), g(z)
        i, j = min(int(fi), N - 2), min(int(fj), N - 2)
        tx, tz = fi - i, fj - j
        a, b, c, d = h[j * N + i], h[j * N + i + 1], h[(j + 1) * N + i], h[(j + 1) * N + i + 1]
        return ((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz) / 10
    return at


def smoothstep(x, a, b):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def build(tid):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m = json.load(open(os.path.join(ROOT, 'public', 'maps', f'{tid}.json')))
    tr = load_track(tid)
    path = [(tr['path'][i], tr['path'][i + 1]) for i in range(0, len(tr['path']), 2)]
    kd = KDTree(len(path))
    for i, (x, z) in enumerate(path):
        kd.insert((x, z, 0), i)
    kd.balance()
    dem = dem_sampler(m)
    rnd = random.Random(7)
    tints = STYLES[tid]['tints']
    arcades = STYLES[tid]['arcades']

    def near(x, z):
        _, i, d = kd.find((x, z, 0))
        return i, d

    def ground(x, z):
        """Same rule as the game: real terrain, flattened into the road near the circuit."""
        d0 = dem(x, z)
        i, d = near(x, z)
        if d > 170:
            return d0
        wall = tr['half'][i] + RUNOFF
        road = tr['elev'][i] - 0.25
        dd = d - wall
        if dd < 2:
            return road
        return road + (d0 - road) * smoothstep(dd, 2, 48)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    uvt = bm.loops.layers.uv.new('UVTile')
    col = bm.loops.layers.color.new('Col')
    facade_i, roof_i, cornice_i, rep_i = 0, 1, 2, 3
    tw, th = 1 / ATLAS_COLS, 1 / ATLAS_ROWS

    def tile_uv(kind, lit):
        c, r = TILE.get((kind, lit), TILE.get((kind, False)))
        # Atlas row 0 is the top of the image (glTF UV origin top-left after export flip).
        u0, v0 = c * tw, 1 - (r + 1) * th
        return u0, v0

    def quad(p, uvs, mi, color, tile=(0.0, 0.0)):
        vs = [bm.verts.new(q) for q in p]
        f = bm.faces.new(vs)
        f.material_index = mi
        for lp, t in zip(f.loops, uvs):
            lp[uv].uv = t
            lp[uvt].uv = tile
            lp[col] = (*color, 1)
        return f

    clears = [(x, z, LANDMARK_CLEAR[n]) for n, x, z, _ in m['landmarks'] if n in LANDMARK_CLEAR]
    kept = dropped = hero_n = 0
    for bi, (ring, h, minh, kind) in enumerate(m['buildings']):
        if len(ring) < 3:
            continue
        cx0 = sum(p[0] for p in ring) / len(ring)
        cz0 = sum(p[1] for p in ring) / len(ring)
        if any(math.hypot(cx0 - x, cz0 - z) < r for x, z, r in clears):
            dropped += 1
            continue
        # Off the barriers (with margin for corners the game rounds off).
        dmin = min(near(x, z)[1] - (tr['half'][near(x, z)[0]] + RUNOFF) for x, z in ring)
        if dmin < 3.0:
            dropped += 1
            continue
        kept += 1
        g0 = min(ground(x, z) for x, z in ring)
        # Towers get glass curtain walls; mid-rise offices ribbon windows.
        glassy = h > 45 or (kind == 4 and h > 30)
        office = not glassy and kind == 4 and h > 14
        dist = min(near(x, z)[1] for x, z in ring)
        hero = dist < 90
        hero_n += hero
        tint = lin3(tints[bi % len(tints)])
        base = g0 - 0.8 if minh <= 0 else g0 + minh
        top = g0 + h
        # Storeys: ground floor (shops/arcades) then upper storeys; parapet above.
        levels = []
        y = base
        if minh <= 0 and h >= 7:
            levels.append(('ground', y, g0 + GROUND))
            y = g0 + GROUND
        n_up = max(1, int((top - 0.9 - y) / STOREY)) if top - y > 2 else 0
        for k in range(n_up):
            levels.append(('top' if k == n_up - 1 else 'upper', y, y + STOREY))
            y += STOREY
        if not levels:
            levels.append(('upper', base, top))
            y = top
        roof_y = max(y, top) if top - y < 2.5 else top
        # Blender coords: X = x (east), Y = -z (north), Z = up. Counter-clockwise rings in X/Y.
        P = [(x, -z) for x, z in ring]
        area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
        if area < 0:
            P = P[::-1]
        cx = sum(p[0] for p in P) / len(P)
        cy = sum(p[1] for p in P) / len(P)
        n = len(P)
        for e in range(n):
            (ax, ay), (bx, by) = P[e], P[(e + 1) % n]
            L = math.hypot(bx - ax, by - ay)
            if L < 0.3:
                continue
            # Outward normal (CCW ring: right-hand side) and whether this face looks at the circuit.
            nx, ny = (by - ay) / L, -(bx - ax) / L
            mx, my = (ax + bx) / 2, (ay + by) / 2
            pi, pd = near(mx, -my)
            px, pz = path[pi]
            to_track = Vector((px - mx, -pz - my))
            facing = hero and to_track.length < 70 and (nx * to_track.x + ny * to_track.y) / max(to_track.length, 1e-6) > 0.35
            bays = max(1, round(L / BAY))
            short = L < 2.6
            if not facing and not short:
                # Away from the circuit: ground floor, all upper storeys and the top storey are one quad each;
                # the tile repeats along and up them (shader wraps UV0 inside the atlas tile given by UV1).
                ups = [l for l in levels if l[0] == 'upper']
                runs = [l for l in levels if l[0] != 'upper'] + ([('upper', ups[0][1], ups[-1][2])] if ups else [])
                for lv, y0, y1 in runs:
                    r = rnd.random()
                    if lv == 'ground':
                        k_ = 'shop' if r < 0.5 else 'window_small'
                    elif lv == 'top':
                        k_ = 'curtain_top' if glassy else 'office_top' if office else 'window_top'
                    else:
                        k_ = 'curtain' if glassy else 'office' if office else ('window_closed' if r < 0.3 and STYLES[tid]['shutter'] else ('window_small' if r < 0.4 else 'window'))
                    lit = rnd.random() < 0.3
                    u0, v0 = tile_uv(k_, lit)
                    reps = len(ups) if lv == 'upper' else 1
                    quad([(ax, ay, y0), (bx, by, y0), (bx, by, y1), (ax, ay, y1)],
                         [(0, 0), (bays, 0), (bays, reps), (0, reps)], rep_i, tint, (u0, v0))
                levels_here = []
            else:
                levels_here = levels
            for li, (lv, y0, y1) in enumerate(levels_here):
                for b in range(bays):
                    t0, t1 = b / bays, (b + 1) / bays
                    x0, y0_ = ax + (bx - ax) * t0, ay + (by - ay) * t0
                    x1, y1_ = ax + (bx - ax) * t1, ay + (by - ay) * t1
                    r = rnd.random()
                    if short:
                        k_, lit = 'blank', False
                    elif lv == 'ground':
                        if facing:
                            k_ = 'arcade' if (arcades and bi % 3 == 0) else ('shop_awning' if r < 0.55 else 'shop')
                        else:
                            k_ = 'door' if r < 0.12 else ('shop' if r < 0.4 else 'window_small')
                        lit = rnd.random() < 0.6
                    elif lv == 'top':
                        k_, lit = ('curtain_top' if glassy else 'office_top' if office else 'window_top'), rnd.random() < 0.3
                    elif glassy or office:
                        k_, lit = ('curtain' if glassy else 'office'), rnd.random() < 0.35
                    else:
                        if facing or hero:
                            k_ = 'window_balcony' if r < 0.4 and STYLES[tid]['iron'] else ('window_closed' if r < 0.58 and STYLES[tid]['shutter'] else 'window')
                        else:
                            k_ = 'window_closed' if r < 0.3 and STYLES[tid]['shutter'] else ('window_small' if r < 0.45 else 'window')
                        lit = rnd.random() < 0.32
                    u0, v0 = tile_uv(k_, lit)
                    quad([(x0, y0_, y0), (x1, y1_, y0), (x1, y1_, y1), (x0, y0_, y1)],
                         [(u0, v0), (u0 + tw, v0), (u0 + tw, v0 + th), (u0, v0 + th)], facade_i, tint)
            # Parapet strip up to the roof line.
            if roof_y > y + 0.05:
                u0, v0 = tile_uv('blank', False)
                quad([(ax, ay, y), (bx, by, y), (bx, by, roof_y + 0.9), (ax, ay, roof_y + 0.9)],
                     [(u0, v0 + th * 0.2), (u0 + tw, v0 + th * 0.2), (u0 + tw, v0 + th * 0.5), (u0, v0 + th * 0.5)], facade_i, tint)
            else:
                u0, v0 = tile_uv('blank', False)
                quad([(ax, ay, y), (bx, by, y), (bx, by, y + 0.9), (ax, ay, y + 0.9)],
                     [(u0, v0 + th * 0.2), (u0 + tw, v0 + th * 0.2), (u0 + tw, v0 + th * 0.5), (u0, v0 + th * 0.5)], facade_i, tint)
            # 3D cornice on facades the racers see.
            if facing and L > 2:
                ytop = max(y, roof_y)
                o = 0.45
                quad([(ax, ay, ytop - 0.05), (bx, by, ytop - 0.05), (bx + nx * o, by + ny * o, ytop + 0.12), (ax + nx * o, ay + ny * o, ytop + 0.12)],
                     [(0, 0)] * 4, cornice_i, (0.95, 0.95, 0.93))
                quad([(ax + nx * o, ay + ny * o, ytop + 0.12), (bx + nx * o, by + ny * o, ytop + 0.12), (bx + nx * o, by + ny * o, ytop + 0.4), (ax + nx * o, ay + ny * o, ytop + 0.4)],
                     [(0, 0)] * 4, cornice_i, (0.98, 0.98, 0.96))
                quad([(ax + nx * o, ay + ny * o, ytop + 0.4), (bx + nx * o, by + ny * o, ytop + 0.4), (bx, by, ytop + 0.4), (ax, ay, ytop + 0.4)],
                     [(0, 0)] * 4, cornice_i, (0.9, 0.9, 0.88))
        # Roof terrace inside the parapet.
        ry = max(y, roof_y)
        vs = [bm.verts.new((x, yy, ry + 0.15)) for x, yy in P]
        try:
            f = bm.faces.new(vs)
            f.material_index = roof_i
            rc = lin3(ROOFS[tid][rnd.randrange(len(ROOFS[tid]))])
            for lp in f.loops:
                lp[col] = (*rc, 1)
                lp[uv].uv = (0, 0)
        except ValueError:
            pass
        # Domes on churches, mosques and temples; a minaret beside each mosque.
        dome = DOMES.get(tid)
        if dome and kind in (1, 2, 3) and h < 45 and abs(area) > 60:
            dcol = lin3(dome[0])
            r = min(math.sqrt(abs(area) / 2) * 0.32, 13.0)
            rings, seg = 6, 16
            rows = []
            for k in range(rings + 1):
                th = (math.pi / 2) * k / rings
                rows.append([(cx + math.cos(a) * r * math.cos(th), cy + math.sin(a) * r * math.cos(th), ry + 0.15 + math.sin(th) * r * 0.95)
                             for a in [math.tau * i / seg for i in range(seg)]])
            for k in range(rings):
                for i in range(seg):
                    j = (i + 1) % seg
                    quad([rows[k][i], rows[k][j], rows[k + 1][j], rows[k + 1][i]], [(0, 0)] * 4, cornice_i, dcol)
            if kind == 2 and dome[1]:
                mx, my = P[0][0] * 0.8 + cx * 0.2, P[0][1] * 0.8 + cy * 0.2
                mh = ry + max(12.0, h * 1.6)
                for q in range(4):
                    a0, a1 = math.tau * q / 4 + math.pi / 4, math.tau * (q + 1) / 4 + math.pi / 4
                    p0 = (mx + math.cos(a0) * 1.8, my + math.sin(a0) * 1.8)
                    p1 = (mx + math.cos(a1) * 1.8, my + math.sin(a1) * 1.8)
                    quad([(p0[0], p0[1], g0 - 0.5), (p1[0], p1[1], g0 - 0.5), (p1[0], p1[1], mh), (p0[0], p0[1], mh)], [(0, 0)] * 4, cornice_i, tint)
                    quad([(p0[0], p0[1], mh), (p1[0], p1[1], mh), (mx, my, mh + 3.5), (mx, my, mh + 3.5)], [(0, 0)] * 4, cornice_i, dcol)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    me = bpy.data.meshes.new(f'{tid}_buildings')
    bm.to_mesh(me)
    bm.free()
    for name in ('facade', 'roof', 'cornice', 'facade_rep'):
        mt = bpy.data.materials.new(name)
        mt.use_nodes = True
        vc = mt.node_tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        mt.node_tree.links.new(vc.outputs['Color'], mt.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
        me.materials.append(mt)
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(f'{tid}_buildings', me)
    bpy.context.scene.collection.objects.link(ob)
    out = os.path.join(ROOT, 'public', 'models', 'city', f'{tid}.glb')
    bpy.ops.object.select_all(action='SELECT')
    kw = dict(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_materials='EXPORT',
              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=True)
    print(f'CITY {tid}: kept {kept} (hero {hero_n}), dropped {dropped}, {len(me.polygons)} faces, {os.path.getsize(out) // 1024} KB')


for c in argv:
    build(c)
