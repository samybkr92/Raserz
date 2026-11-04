#!/usr/bin/env python3
"""Bake real-world circuits and city data for every track.

Sources: OpenStreetMap via Overpass (streets, buildings, land use, water, trees; ODbL — credit
"© OpenStreetMap contributors") and AWS Terrain Tiles (terrarium elevation; real coastlines and hills).

For each track: fetch the area around a real landmark, build the drivable street graph, search
loops of real streets (length, no doubling back, no parallel carriageway pairs, few hairpins,
landmark in view, waterfront when the city has one), then write
  src/data/realTracks.ts        — the circuits (bundled: physics, AI and tests use the real roads)
  public/maps/<id>.json         — city data for rendering (terrain, buildings, roads, areas, trees)
  <preview dir>/<id>.png        — top-down preview of the chosen loop over the city

Usage: python3 tools/maps/bake.py [ids...] [--preview DIR]
"""
from __future__ import annotations

import io
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import networkx as nx
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools' / 'maps' / 'cache'
OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter']
OVERTURE = 's3://overturemaps-us-west-2/release/2026-10-21.0'
TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'

# Real places. center = where the circuit is searched for; landmarks = what the race shows off.
# terrain = backdrop extent in metres (mountains/volcanoes far away need more).
CITIES: dict[str, dict] = {
    # The arcaded harbour front (Boulevard Zighoud Youcef / Che Guevara) above the port, back along Benboulaid;
    # Maqam Echahid lit on its hill to the south, the white city and Kasbah climbing behind.
    # Algiers stage: from Bouzaréah village and its observatory high over the whole bay, past Notre-Dame d'Afrique on its cliff, down the Bab El Oued seafront past the Casbah and the
    # arcades of the Front de Mer, up the Telemly hill road to Maqam Echahid, down by the Jardin d'Essai to the
    # Sablettes and along the bay to Djamaa El Djazair.
    'algiers': dict(center=(36.7770, 3.0612), coast=True, terrain=14000,
                    route=[(36.7903, 3.0173), (36.8031, 3.0268), (36.8019, 3.0428), (36.8040, 3.0470), (36.7945, 3.0560), (36.7883, 3.0640), (36.7858, 3.0624),
                           (36.7809, 3.0613), (36.7729, 3.0588), (36.7710, 3.0511), (36.7624, 3.0471), (36.7502, 3.0551),
                           (36.7457, 3.0697), (36.7467, 3.0727), (36.7451, 3.1058), (36.7348, 3.1403)],
                    area=(36.770, 3.080, 7500),
                    sights=[('Bouzaréah', 36.7903, 3.0173), ('Observatoire', 36.8031, 3.0268), ("Notre-Dame d'Afrique", 36.8019, 3.0428), ('Bab El Oued', 36.7945, 3.0560), ('Kasbah', 36.7858, 3.0624),
                            ('Front de Mer', 36.7809, 3.0613), ('Telemly', 36.7710, 3.0511), ('Maqam Echahid', 36.7457, 3.0697),
                            ("Jardin d'Essai", 36.7467, 3.0727), ('Les Sablettes', 36.7451, 3.1058), ('Djamaa El Djazair', 36.7348, 3.1403)],
                    landmarks=[('notre-dame-afrique', 36.8012, 3.0420), ('maqam-echahid', 36.7456, 3.0697), ('ketchaoua', 36.7853, 3.0608),
                               ('port-cranes', 36.7680, 3.0640), ('djamaa-el-djazair', 36.7347, 3.1403)]),
    'tokyo': dict(center=(35.6600, 139.7010), landmarks=[('shibuya-crossing', 35.6595, 139.7005), ('tokyo-tower', 35.6586, 139.7454)]),
    'rocky': dict(center=(51.1770, -115.5700), terrain=14000, landmarks=[('cascade-mountain', 51.2210, -115.5590)]),
    'london': dict(center=(51.5010, -0.1230), river=True, landmarks=[('big-ben', 51.5007, -0.1246), ('london-eye', 51.5033, -0.1196)]),
    'marrakech': dict(center=(31.6250, -7.9915), terrain=9000, landmarks=[('koutoubia', 31.6237, -7.9937), ('jemaa-el-fnaa', 31.6258, -7.9892)]),
    # Munich stage: from the cushion arena at Fröttmaning down Leopoldstraße through the Siegestor, round the old town by
    # the Isartor, Maximilianstraße and the Isar embankments to the Friedensengel, over the river by the Deutsches Museum,
    # past Stachus and Königsplatz to the Olympiapark.
    'autobahn': dict(center=(48.1560, 11.5815), terrain=14000,
                     route=[(48.2188, 11.6236), (48.1960, 11.6130), (48.1617, 11.5862), (48.1524, 11.5821), (48.1428, 11.5763),
                            (48.1351, 11.5820), (48.1364, 11.5944), (48.1413, 11.5970), (48.1455, 11.5653), (48.1744, 11.5537)],
                     area=(48.170, 11.585, 7500),
                     sights=[('Fröttmaning Arena', 48.2188, 11.6236), ('Freimann', 48.1960, 11.6130), ('Schwabing', 48.1617, 11.5862),
                             ('Siegestor', 48.1524, 11.5821), ('Odeonsplatz', 48.1428, 11.5763), ('Isartor', 48.1351, 11.5820),
                             ('Maximilianstraße', 48.1364, 11.5944), ('Friedensengel', 48.1413, 11.5970), ('Deutsches Museum', 48.1310, 11.5860),
                             ('Stachus', 48.1398, 11.5646), ('Königsplatz', 48.1455, 11.5653), ('Olympiapark', 48.1744, 11.5537)],
                     landmarks=[('cushion-arena', 48.2188, 11.6236), ('siegestor', 48.1525, 11.5822), ('frauenkirche', 48.1386, 11.5736),
                                ('friedensengel', 48.1413, 11.5970), ('olympic-tower', 48.1744, 11.5536)]),
    'jungle': dict(center=(10.4690, -84.6450), terrain=16000, landmarks=[('arenal-volcano', 10.4626, -84.7032)]),
    'outback': dict(center=(-17.9560, 122.2330), coast=True, terrain=9000, landmarks=[('cable-beach', -17.9330, 122.2100)]),
    'cape': dict(center=(-33.9060, 18.4190), coast=True, terrain=12000, landmarks=[('table-mountain', -33.9628, 18.4098), ('lions-head', -33.9356, 18.3888)]),
    'steppe': dict(center=(47.9189, 106.9176), terrain=12000, landmarks=[('sukhbaatar-square', 47.9189, 106.9176)]),
    'riyadh': dict(center=(24.7120, 46.6740), landmarks=[('kingdom-centre', 24.7114, 46.6744), ('al-faisaliah', 24.6904, 46.6853)]),
    'simien': dict(center=(12.6075, 37.4690), terrain=14000, landmarks=[('fasil-ghebbi', 12.6077, 37.4692)]),
    'fiesta': dict(center=(17.0615, -96.7255), terrain=9000, landmarks=[('zocalo', 17.0606, -96.7253), ('santo-domingo', 17.0657, -96.7232)]),
    # Rio stage: São Conrado and the Niemeyer cliff road over the sea, Leblon, round the Lagoa under Corcovado, Ipanema,
    # Arpoador, the length of Copacabana's Avenida Atlântica, Leme, the Botafogo seafront and Praia Vermelha under the Sugarloaf.
    'rio': dict(center=(-22.9700, -43.1830), coast=True, terrain=14000,
                route=[(-22.9975, -43.2560), (-22.9921, -43.2338), (-22.9860, -43.2243), (-22.9700, -43.2140), (-22.9590, -43.2060),
                       (-22.9730, -43.1960), (-22.9855, -43.2050), (-22.9875, -43.1925), (-22.9757, -43.1866), (-22.9644, -43.1698),
                       (-22.9480, -43.1820), (-22.9552, -43.1647)],
                area=(-22.975, -43.205, 6500),
                sights=[('São Conrado', -22.9975, -43.2560), ('Avenida Niemeyer', -22.9921, -43.2338), ('Leblon', -22.9860, -43.2243),
                        ('Lagoa', -22.9590, -43.2060), ('Ipanema', -22.9855, -43.2050), ('Arpoador', -22.9875, -43.1925),
                        ('Copacabana', -22.9757, -43.1866), ('Leme', -22.9644, -43.1698), ('Botafogo', -22.9480, -43.1820),
                        ('Pão de Açúcar', -22.9552, -43.1647)],
                landmarks=[('corcovado', -22.9519, -43.2105)]),
    # Shanghai, Lujiazui: the ring road at the feet of the Oriental Pearl, Jin Mao, World Financial Center and
    # Shanghai Tower, the Huangpu and the Bund across the water (replaces the Great Wall for China).
    'shanghai': dict(center=(31.2375, 121.5010), river=True, search=(31.2370, 121.5020), minlen=1500,
                     prefer=['陆家嘴', '世纪大道', '银城', '花园石桥', 'Lujiazui', 'Century', 'Yincheng'],
                     landmarks=[('oriental-pearl', 31.2397, 121.4998), ('shanghai-tower', 31.2335, 121.5056),
                                ('jin-mao', 31.2353, 121.5015), ('swfc', 31.2347, 121.5075), ('the-bund', 31.2400, 121.4900)]),
    'riviera': dict(center=(48.8580, 2.2930), river=True, landmarks=[('eiffel-tower', 48.8584, 2.2945), ('trocadero', 48.8616, 2.2893)]),
    'dubai': dict(center=(25.1960, 55.2750), landmarks=[('burj-khalifa', 25.1972, 55.2744)]),
    # Times Square: Broadway and Seventh Avenue under the billboards, Empire State to the south.
    'new-york': dict(center=(40.7580, -73.9855), prefer=['Broadway', '7th Avenue', 'Seventh Avenue', 'West 42nd'],
                     landmarks=[('times-square', 40.7580, -73.9855), ('empire-state', 40.7484, -73.9857)]),
    'colosseum': dict(center=(41.8900, 12.4925), landmarks=[('colosseum', 41.8902, 12.4922), ('altare-della-patria', 41.8946, 12.4831)]),
    'santorini': dict(center=(36.4170, 25.4320), coast=True, terrain=10000, landmarks=[('fira-caldera', 36.4166, 25.4300)]),
    'costa-brava': dict(center=(41.6995, 2.8450), coast=True, terrain=9000, landmarks=[('lloret-beach', 41.6985, 2.8460)]),
    # Béjaïa: the port boulevard under Yemma Gouraya, Cap Carbon's lighthouse out on the point (the final race).
    # Stage (~24 km: about 10 min at 250 HP, 7 at 1000 HP): from the Yemma Gouraya fort down the mountain through the
    # hillside villages to Tala Merkha, round the southern hills of Ighil Ouazzoug, Iryahen and Ihaddaden above the
    # gulf, into the old town and along the seafront to the finish at Brise de Mer.
    # Bejaia stage at sunset: down from Yemma Gouraya by the Route de Boulimat above the sea, through the hill villages
    # (Tala Merkha, Ighil Ouazzoug, Iryahen), along the bay at Sidi Ali Lebhar and the whole length of the port, up Rue de
    # la Liberté and Boulevard Amirouche through the French town to the Place du 1er Novembre balcony and Brise de Mer.
    'bejaia': dict(center=(36.7525, 5.0840), coast=True, terrain=14000,
                   route=[(36.7631, 5.0756), (36.7549, 5.0408), (36.7319, 5.0518), (36.7215, 5.0678), (36.7197, 5.0691),
                          (36.7470, 5.0830), (36.7516, 5.0676), (36.7537, 5.0821), (36.7524, 5.0854), (36.7571, 5.0937)],
                   area=(36.775, 5.022, 8000),
                   sights=[('Yemma Gouraya', 36.7631, 5.0756), ('Route de Boulimat', 36.7592, 5.0549), ('Tala Merkha', 36.7537, 5.0430),
                           ('Ighil Ouazzoug', 36.7319, 5.0518), ('Iryahen', 36.7215, 5.0678), ('Sidi Ali Lebhar', 36.7262, 5.0693),
                           ('Port of Bejaia', 36.7378, 5.0757), ('Rue de la Liberté', 36.7524, 5.0708), ('Boulevard Amirouche', 36.7534, 5.0823),
                           ('Place du 1er Novembre', 36.7524, 5.0854), ('Brise de Mer', 36.7571, 5.0937)],
                   landmarks=[('cap-carbon', 36.7769, 5.1047), ('yemma-gouraya', 36.7631, 5.0756), ('port-cranes', 36.7430, 5.0860)]),
    # Monte-Carlo: the loop search centres on the casino quarter (Monaco's old town is too tight for a full lap).
    'monaco': dict(center=(43.7384, 7.4246), coast=True, terrain=9000, search=(43.7405, 7.4270), minlen=1600,
                   landmarks=[('casino', 43.7396, 7.4277), ('port-hercule', 43.7350, 7.4240)]),
    'bergen': dict(center=(60.3960, 5.3230), coast=True, terrain=12000, landmarks=[('bryggen', 60.3975, 5.3245), ('floyen', 60.3940, 5.3420)]),
    'istanbul': dict(center=(41.0070, 28.9770), coast=True, terrain=8000, landmarks=[('hagia-sophia', 41.0086, 28.9802), ('blue-mosque', 41.0054, 28.9768)]),
    'mumbai': dict(center=(18.9340, 72.8240), coast=True, landmarks=[('marine-drive', 18.9400, 72.8235), ('gateway-of-india', 18.9220, 72.8347)]),
    'seoul': dict(center=(37.5700, 126.9780), terrain=10000, landmarks=[('gyeongbokgung', 37.5796, 126.9770), ('namsan-tower', 37.5512, 126.9882)]),
    'singapore': dict(center=(1.2850, 103.8590), coast=True, landmarks=[('marina-bay-sands', 1.2834, 103.8607), ('merlion', 1.2868, 103.8545)]),
    'buenos-aires': dict(center=(-34.6037, -58.3816), prefer=['9 de Julio', 'Corrientes', 'de Mayo'],
                         landmarks=[('obelisco', -34.6037, -58.3816), ('casa-rosada', -34.6081, -58.3703)]),
    'queenstown': dict(center=(-45.0312, 168.6626), coast=True, terrain=16000, landmarks=[('skyline-gondola', -45.0270, 168.6550), ('remarkables', -45.0550, 168.8100)]),
    'pharaohs': dict(center=(29.9780, 31.1330), terrain=10000, landmarks=[('great-pyramid', 29.9792, 31.1342), ('sphinx', 29.9753, 31.1376)]),
}

DRIVE = {'motorway': 1.1, 'motorway_link': 1.7, 'trunk': 1.0, 'primary': 1.0, 'secondary': 1.05, 'tertiary': 1.15, 'unclassified': 1.35, 'residential': 1.5,
         'trunk_link': 1.6, 'primary_link': 1.6, 'secondary_link': 1.6, 'tertiary_link': 1.6, 'living_street': 2.2, 'pedestrian': 2.6}
HALF = {'motorway': 10.0, 'trunk': 9.5, 'primary': 9.0, 'secondary': 8.5, 'tertiary': 8.0, 'unclassified': 7.5, 'residential': 7.5,
        'living_street': 7.0, 'pedestrian': 7.0}
RUNOFF = 6.5


# ---------------------------------------------------------------- fetching

def fetch(url: str, data: bytes | None = None, tries: int = 5) -> bytes:
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': 'WorldBuggyRacing-bake/1.0 (offline map bake)'})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - retry any network error
            wait = 2 ** (i + 1)
            print(f'    fetch failed ({e}); retry in {wait}s', file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f'could not fetch {url}')


def overpass(query: str, key: str) -> dict:
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / f'{key}-{bb[0]:.4f}_{bb[1]:.4f}_{bb[2]:.4f}_{bb[3]:.4f}.json'
    if f.exists():
        return json.loads(f.read_text())
    body = urllib.parse.urlencode({'data': query}).encode()
    last: Exception | None = None
    for url in OVERPASS:
        try:
            raw = fetch(url, body, tries=3)
            data = json.loads(raw)
            f.write_text(json.dumps(data))
            return data
        except Exception as e:  # noqa: BLE001
            last = e
    raise RuntimeError(f'overpass failed: {last}')


_con = None


def duck():
    """DuckDB with anonymous S3 access to the Overture Maps release, through the session proxy."""
    global _con
    if _con is None:
        import duckdb
        _con = duckdb.connect()
        _con.execute('INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;')
        proxy = os.environ.get('HTTPS_PROXY', '').replace('http://', '').replace('https://', '')
        if proxy:
            _con.execute(f"SET http_proxy='{proxy}'")
        if os.path.exists('/root/.ccr/ca-bundle.crt'):
            _con.execute("SET ca_cert_file='/root/.ccr/ca-bundle.crt'")
        _con.execute("CREATE OR REPLACE SECRET anon (TYPE S3, PROVIDER config, KEY_ID '', SECRET '', REGION 'us-west-2')")
    return _con


def ovt(kind: str, bb: tuple[float, float, float, float], cols: str, key: str, where: str = '') -> list[dict]:
    """Overture rows (geometry as WKT) intersecting a lon/lat box; cached on disk."""
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / f'{key}-{bb[0]:.4f}_{bb[1]:.4f}_{bb[2]:.4f}_{bb[3]:.4f}.json'
    if f.exists():
        return json.loads(f.read_text())
    w, s_, e, n = bb
    q = (f"SELECT {cols}, ST_AsText(geometry) AS wkt FROM read_parquet('{OVERTURE}/{kind}/*', hive_partitioning=1) "
         f'WHERE bbox.xmax > {w} AND bbox.xmin < {e} AND bbox.ymax > {s_} AND bbox.ymin < {n} {where}')
    for i in range(4):
        try:
            cur = duck().execute(q)
            names = [d[0] for d in cur.description]
            rows = [dict(zip(names, r)) for r in cur.fetchall()]
            f.write_text(json.dumps(rows, default=str))
            return rows
        except Exception as ex:  # noqa: BLE001 - network hiccups: retry
            print(f'    overture {kind} failed ({str(ex)[:120]}); retry', file=sys.stderr)
            time.sleep(2 ** (i + 2))
    raise RuntimeError(f'overture {kind} failed')


def llbox(p: 'Proj', r: float) -> tuple[float, float, float, float]:
    s_, w = p.ll(-r, r)
    n, e = p.ll(r, -r)
    return (w, s_, e, n)


class Dem:
    """Terrarium elevation tiles (metres), sampled bilinearly in lat/lon."""

    def __init__(self, z: int):
        self.z = z
        self.tiles: dict[tuple[int, int], np.ndarray] = {}

    def tile(self, x: int, y: int) -> np.ndarray:
        k = (x, y)
        if k not in self.tiles:
            f = CACHE / f'dem-{self.z}-{x}-{y}.png'
            if not f.exists():
                CACHE.mkdir(parents=True, exist_ok=True)
                f.write_bytes(fetch(TERRAIN.format(z=self.z, x=x, y=y)))
            a = np.asarray(Image.open(f).convert('RGB'), dtype=np.float64)
            self.tiles[k] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        return self.tiles[k]

    def px(self, lat: float, lon: float) -> tuple[float, float]:
        n = 2 ** self.z
        x = (lon + 180) / 360 * n * 256
        lr = math.radians(lat)
        y = (1 - math.log(math.tan(lr) + 1 / math.cos(lr)) / math.pi) / 2 * n * 256
        return x, y

    def at(self, lat: float, lon: float) -> float:
        x, y = self.px(lat, lon)
        x0, y0 = math.floor(x - 0.5), math.floor(y - 0.5)
        fx, fy = x - 0.5 - x0, y - 0.5 - y0

        def h(px: int, py: int) -> float:
            t = self.tile(px // 256, py // 256)
            return float(t[py % 256, px % 256])
        return (h(x0, y0) * (1 - fx) * (1 - fy) + h(x0 + 1, y0) * fx * (1 - fy) + h(x0, y0 + 1) * (1 - fx) * fy + h(x0 + 1, y0 + 1) * fx * fy)


# ---------------------------------------------------------------- projection

class Proj:
    """Local metres: x east, z south (three.js: -z is north)."""

    def __init__(self, lat: float, lon: float):
        self.lat0, self.lon0 = lat, lon
        self.kx = 111320 * math.cos(math.radians(lat))
        self.kz = 110540

    def xz(self, lat: float, lon: float) -> tuple[float, float]:
        return (lon - self.lon0) * self.kx, -(lat - self.lat0) * self.kz

    def ll(self, x: float, z: float) -> tuple[float, float]:
        return self.lat0 - z / self.kz, self.lon0 + x / self.kx


def bbox(p: Proj, r: float) -> str:
    s, w = p.ll(-r, r)
    n, e = p.ll(r, -r)
    return f'{s:.6f},{w:.6f},{n:.6f},{e:.6f}'


# ---------------------------------------------------------------- loop search

def road_graph(segs: list[dict], proj: Proj, prefer: list[str] = ()) -> nx.Graph:
    """Street graph from Overture road segments: nodes are junction connectors, edges keep their geometry."""
    from shapely import wkt as _wkt
    from shapely.ops import substring
    g = nx.Graph()
    for sg in segs:
        hw = sg['class'] or 'unknown'
        if hw not in DRIVE:
            continue
        flags = json.dumps(sg.get('road_flags') or '')
        if 'is_tunnel' in flags or 'is_indoor' in flags:
            continue
        conns = sg.get('connectors') or []
        if isinstance(conns, str):
            conns = json.loads(conns.replace("'", '"'))
        if len(conns) < 2:
            continue
        line = _wkt.loads(sg['wkt'])
        if line.geom_type != 'LineString':
            continue
        xy = LineString([proj.xz(lat, lon) for lon, lat in line.coords])
        surf = ''
        rs_ = sg.get('road_surface')
        if rs_:
            surf = str(rs_).split("'value': '")[1].split("'")[0] if "'value': '" in str(rs_) else ''
        nm = ''
        names = sg.get('names')
        if names and "'primary': '" in str(names):
            nm = str(names).split("'primary': '")[1].split("'")[0]
        conns = sorted(conns, key=lambda c: c['at'])
        for c0, c1 in zip(conns, conns[1:]):
            part = substring(xy, c0['at'], c1['at'], normalized=True)
            if part.geom_type != 'LineString' or part.length < 0.5:
                continue
            a, b = c0['connector_id'], c1['connector_id']
            g.add_node(a, xy=part.coords[0])
            g.add_node(b, xy=part.coords[-1])
            if g.has_edge(a, b) and g[a][b]['length'] <= part.length:
                continue
            liked = any(k in nm for k in prefer)
            g.add_edge(a, b, length=part.length, cost=part.length * DRIVE[hw] * (0.45 if liked else 1), hw=hw, name=nm, surface=surf,
                       geom=list(part.coords), src=a, liked=liked)
    if g.number_of_nodes():
        big = max(nx.connected_components(g), key=len)
        g = g.subgraph(big).copy()
    return g


def edge_xy(g: nx.Graph, a, b) -> list[tuple[float, float]]:
    e = g[a][b]
    pts = e['geom']
    return pts if e['src'] == a else pts[::-1]


def cycle_xy(g: nx.Graph, cyc: list) -> np.ndarray:
    out: list[tuple[float, float]] = []
    for a, b in zip(cyc, cyc[1:] + cyc[:1]):
        pts = edge_xy(g, a, b)
        out.extend(pts[:-1])
    return np.array(out)


def path_xy(g: nx.Graph, path: list) -> np.ndarray:
    out: list[tuple[float, float]] = []
    for a, b in zip(path, path[1:]):
        out.extend(edge_xy(g, a, b)[:-1])
    out.append(g.nodes[path[-1]]['xy'])
    return np.array(out)


def coastal_fraction(rs: np.ndarray, proj: Proj, dem: 'Dem', every: int = 6) -> float:
    """Share of the circuit within ~150 m of the sea (real elevation at or below sea level)."""
    hits = 0
    pts = rs[::every]
    for x, z in pts:
        near = False
        for ang in range(0, 360, 45):
            for d in (80, 180, 320):
                lat, lon = proj.ll(x + d * math.cos(math.radians(ang)), z + d * math.sin(math.radians(ang)))
                if dem.at(lat, lon) <= 0.3:
                    near = True
                    break
            if near:
                break
        hits += near
    return hits / max(len(pts), 1)


def turn_profile(pts: np.ndarray, win: float = 18.0) -> np.ndarray:
    """Heading change (radians) over ±win metres at each point of a closed polyline."""
    n = len(pts)
    seg = np.linalg.norm(np.roll(pts, -1, 0) - pts, axis=1)
    cum = np.concatenate([[0], np.cumsum(seg)])
    L = cum[-1]
    out = np.zeros(n)
    for i in range(n):
        def at(d: float) -> np.ndarray:
            s = (cum[i] + d) % L
            j = np.searchsorted(cum, s, side='right') - 1
            j = min(j, n - 1)
            f = (s - cum[j]) / max(seg[j], 1e-6)
            return pts[j] + (pts[(j + 1) % n] - pts[j]) * f
        a, b, c = at(-win), pts[i], at(win)
        v1, v2 = b - a, c - b
        ang = math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1])
        out[i] = abs(ang)
    return out


def resample(pts: np.ndarray, step: float, closed: bool = True) -> np.ndarray:
    nxt = np.roll(pts, -1, 0) if closed else np.vstack([pts[1:], pts[-1:]])
    seg = np.linalg.norm(nxt - pts, axis=1)
    cum = np.concatenate([[0], np.cumsum(seg)])
    L = cum[-1]
    m = max(8, int(L / step))
    out = []
    # A loop's last sample joins back to the first; an open route keeps both of its ends.
    for k in range(m if closed else m + 1):
        s = k * L / m
        j = min(np.searchsorted(cum, s, side='right') - 1, len(pts) - 1)
        f = (s - cum[j]) / max(seg[j], 1e-6)
        out.append(pts[j] + (nxt[j] - pts[j]) * min(f, 1.0))
    return np.array(out)


def despur(p: np.ndarray, reach: float = 32.0, min_arc: float = 140.0) -> np.ndarray:
    """Cut out-and-back spurs: where the route comes back within `reach` of itself after more than `min_arc` metres
    along a thin excursion (its way out and way back run side by side), jump straight across."""
    while True:
        seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
        cum = np.concatenate([[0], np.cumsum(seg)])
        cut = None
        for i in range(0, len(p), 2):
            d = np.linalg.norm(p - p[i], axis=1)
            js = np.where((d < reach) & (cum - cum[i] > min_arc))[0]
            for j in js[::-1]:
                mid = np.arange(i, j + 1)
                mirror = p[i + j - mid]
                if np.mean(np.linalg.norm(p[mid] - mirror, axis=1)) < reach * 1.4:
                    cut = (i, j)
                    break
            if cut:
                break
        if not cut:
            return p
        p = np.vstack([p[:cut[0] + 1], p[cut[1]:]])


def via_route(g: nx.Graph, route: list, proj: Proj) -> list:
    """A point-to-point stage: real roads from the first waypoint to the last, through the others in order,
    avoiding streets it already used (it falls back to reusing one only if there is no other way)."""
    xy = {n: g.nodes[n]['xy'] for n in g.nodes}
    nodes = list(xy)
    arr = np.array([xy[n] for n in nodes])
    # Waypoints snap to a through-junction near them (a cul-de-sac would turn the route round on itself);
    # the start and finish may sit at a dead end.
    junction = np.array([g.degree(n) >= 3 for n in nodes])
    way = []
    for k, (lat, lon) in enumerate(route):
        x, z = proj.xz(lat, lon)
        d = ((arr - (x, z)) ** 2).sum(1)
        if 0 < k < len(route) - 1:
            dj = np.where(junction, d, np.inf)
            if np.isfinite(dj.min()) and dj.min() < (np.sqrt(d.min()) + 250) ** 2:
                d = dj
        way.append(nodes[int(np.argmin(d))])
    path: list = [way[0]]
    used: set = {way[0]}
    drawn: list[LineString] = []
    for a, b in zip(way, way[1:]):
        def w(u, v, e, a=a, b=b):
            if (u in used and u != a) or (v in used and v != a):
                return None
            # Streets running right beside an earlier leg would put its barriers across this road: avoid them.
            gm = e['geom']
            mid = Point(*gm[len(gm) // 2])
            near = u != a and v != a and any(line.distance(mid) < 38 for line in drawn)
            # A race road cannot cross itself: streets that cut across an earlier leg are all but forbidden.
            cross = u != a and v != a and len(gm) > 1 and any(line.crosses(LineString(gm)) for line in drawn)
            return e['cost'] * (400 if cross else 30 if near else 1)
        try:
            leg = nx.shortest_path(g, a, b, weight=w)
        except nx.NetworkXNoPath:
            leg = nx.shortest_path(g, a, b, weight='cost')
        path.extend(leg[1:])
        used.update(leg)
        if len(leg) > 1:
            drawn.append(LineString(path_xy(g, leg)))
    return path


def score_loop(g: nx.Graph, cyc: list, cfg: dict, coast, landmarks_xy: list[tuple[float, float]], strict: bool = True) -> tuple[float, dict] | None:
    """Score a candidate loop; strict=False reports problems of a hand-routed loop instead of rejecting it."""
    problems: list[str] = []

    def bad(why: str) -> bool:
        problems.append(why)
        return strict
    edges = list(zip(cyc, cyc[1:] + cyc[:1]))
    if len(set(cyc)) != len(cyc) and bad('repeats a junction'):
        return None
    L = sum(g[a][b]['length'] for a, b in edges)
    if not cfg.get('minlen', 1300) <= L <= 2550 and bad(f'length {L:.0f}'):
        return None
    pts = cycle_xy(g, cyc)
    ring = LineString(np.vstack([pts, pts[:1]]))
    if not ring.is_simple and bad('crosses itself'):
        return None
    rs = resample(pts, 6.0)
    # Two stretches of track must never run side by side (dual carriageways, out-and-back).
    seg = np.linalg.norm(np.roll(rs, -1, 0) - rs, axis=1)
    cum = np.cumsum(seg)
    Ls = cum[-1]
    d2 = ((rs[:, None, :] - rs[None, :, :]) ** 2).sum(-1)
    along = np.abs(cum[:, None] - cum[None, :])
    along = np.minimum(along, Ls - along)
    if np.any((d2 < 46.0 ** 2) & (along > 140)) and bad('parallel stretches'):
        return None
    turns = turn_profile(rs)
    hairpins = int(np.sum(turns > math.radians(150)))
    if hairpins > 6 and bad(f'{hairpins} hairpins'):
        return None
    sharp = int(np.sum(turns > math.radians(70)))
    major = sum(g[a][b]['length'] for a, b in edges if g[a][b]['hw'] in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary')) / L
    liked = sum(g[a][b]['length'] for a, b in edges if g[a][b].get('liked')) / L
    score = -abs(L - 2000) / 400 + major * 2.0 - sharp * 0.03 - hairpins * 0.6 + liked * 4.0
    info = dict(length=round(L), major=round(major, 2), sharp=sharp, hairpins=hairpins, liked=round(liked, 2))
    if problems:
        info['problems'] = problems
    if coast is not None:
        near = coastal_fraction(rs, *coast)
        score += near * 5.0
        info['coast'] = round(near, 2)
    # Landmarks in view: close enough to tower over the circuit, not inside it.
    line = LineString(np.vstack([rs, rs[:1]]))
    for (lx, lz) in landmarks_xy[:1]:
        d = line.distance(Point(lx, lz))
        score += 1.5 if 120 < d < 1600 else (0.5 if d <= 120 else -1.0)
        info['landmark_m'] = round(d)
    # Centred on the requested spot.
    c = rs.mean(0)
    score -= math.hypot(*c) / 1500
    return score, info


def via_loop(g: nx.Graph, cfg: dict, proj: Proj) -> list:
    """Art-directed circuit: route through the city's chosen waypoints in order, never reusing a street."""
    xy = {n: g.nodes[n]['xy'] for n in g.nodes}
    nodes = list(xy)
    arr = np.array([xy[n] for n in nodes])
    way = []
    for lat, lon in cfg['via']:
        x, z = proj.xz(lat, lon)
        way.append(nodes[int(np.argmin(((arr - (x, z)) ** 2).sum(1)))])
    cyc: list = []
    used_nodes: set = set()
    drawn: list[LineString] = []
    for i, a in enumerate(way):
        b = way[(i + 1) % len(way)]
        free = {a, b}

        def w(u, v, e, free=free):
            if (u in used_nodes and u not in free) or (v in used_nodes and v not in free):
                return None
            gm = e['geom']
            mid = Point(*gm[len(gm) // 2])
            shadow = any(line.distance(mid) < 40 for line in drawn) and u not in free and v not in free
            return e['cost'] * (25 if shadow else 1)
        leg = nx.shortest_path(g, a, b, weight=w)
        used_nodes.update(leg)
        if len(leg) > 1:
            drawn.append(LineString(path_xy(g, leg)))
        cyc.extend(leg[:-1])
    return cyc


def find_loop(g: nx.Graph, cfg: dict, coast, landmarks_xy, proj: Proj | None = None) -> tuple[list, dict]:
    xy = {n: g.nodes[n]['xy'] for n in g.nodes}
    if 'search' in cfg and proj is not None:
        # Look for the loop around another spot than the map centre (the map still covers the whole area).
        ox, oz = proj.xz(*cfg['search'])
        xy = {n: (x - ox, z - oz) for n, (x, z) in xy.items()}
    if 'via' in cfg:
        cyc = via_loop(g, cfg, proj)
        r = score_loop(g, cyc, cfg, coast, landmarks_xy, strict=False)
        print(f'    loop (via): {r[1]} (score {r[0]:.2f})')
        return cyc, r[1]
    # Anchors: well-connected nodes on major roads, spread around the centre.
    deg = dict(g.degree())
    anchors = [n for n in g.nodes if deg[n] >= 3 and 80 < math.hypot(*xy[n]) < 900
               and any(g[n][m]['hw'] in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary') for m in g[n])]
    if len(anchors) < 12:
        anchors = [n for n in g.nodes if deg[n] >= 3 and math.hypot(*xy[n]) < 1000]
    liked_nodes = [n for n in g.nodes if deg[n] >= 3 and math.hypot(*xy[n]) < 1100 and any(g[n][m].get('liked') for m in g[n])]
    rng = np.random.default_rng(7)
    if len(anchors) > 70:
        anchors = [anchors[i] for i in rng.choice(len(anchors), 70, replace=False)]
    anchors = list(dict.fromkeys(liked_nodes[:40] + anchors))
    cands: list[tuple[float, list, dict]] = []
    tried = 0
    for i, a in enumerate(anchors):
        for b in anchors[i + 1:]:
            d = math.dist(xy[a], xy[b])
            if not 300 < d < 1000:
                continue
            tried += 1
            try:
                p1 = nx.shortest_path(g, a, b, weight='cost')
            except nx.NetworkXNoPath:
                continue
            used = set(zip(p1, p1[1:])) | set(zip(p1[1:], p1))
            inner = set(p1[1:-1])
            # The way back must not shadow the way out (other carriageway of the same boulevard).
            out_line = LineString(path_xy(g, p1)) if len(p1) > 1 else None
            mid = {}

            def w(u, v, e):
                if (u, v) in used or u in inner or v in inner:
                    return None
                k = (u, v) if (u, v) in mid else (v, u)
                if k not in mid:
                    gm = e['geom']
                    mx, mz = gm[len(gm) // 2]
                    mid[k] = out_line is not None and out_line.distance(Point(mx, mz)) < 50 and math.dist(xy[u], xy[a]) > 60 and math.dist(xy[u], xy[b]) > 60
                return e['cost'] * (25 if mid[k] else 1)
            try:
                p2 = nx.shortest_path(g, b, a, weight=w)
            except nx.NetworkXNoPath:
                continue
            cyc = p1 + p2[1:-1]
            r = score_loop(g, cyc, cfg, None, landmarks_xy)
            if r:
                cands.append((r[0], cyc, r[1]))
    if not cands:
        raise RuntimeError(f'no loop found ({tried} pairs tried)')
    # The waterfront check is slow (elevation lookups): only rescore the best candidates with it.
    cands.sort(key=lambda c: -c[0])
    seen, top = set(), []
    for c in cands:
        k = frozenset(c[1])
        if k in seen:
            continue
        seen.add(k)
        top.append(c)
        if len(top) >= 12:
            break
    if coast is not None:
        rescored = []
        for c in top:
            r = score_loop(g, c[1], cfg, coast, landmarks_xy)
            if r:
                rescored.append((r[0], c[1], r[1]))
        top = sorted(rescored, key=lambda c: -c[0]) or top
    best = top[0]
    print(f'    loop: {best[2]} (score {best[0]:.2f}, {tried} pairs, {len(cands)} candidates)')
    return best[1], best[2]


# ---------------------------------------------------------------- city features

def ring_xy(geom: list[dict], proj: Proj) -> list[tuple[float, float]]:
    return [proj.xz(p['lat'], p['lon']) for p in geom]


def building_height(t: dict) -> float:
    for k in ('height', 'building:height'):
        if k in t:
            try:
                return float(str(t[k]).split()[0].replace(',', '.'))
            except ValueError:
                pass
    if 'building:levels' in t:
        try:
            return float(str(t['building:levels']).split(';')[0]) * 3.2 + 1.5
        except ValueError:
            pass
    b = t.get('building', 'yes')
    return {'house': 7, 'detached': 7, 'residential': 12, 'apartments': 16, 'commercial': 14, 'retail': 8, 'office': 22,
            'hotel': 24, 'church': 16, 'cathedral': 28, 'mosque': 14, 'temple': 10, 'industrial': 10, 'warehouse': 9,
            'garage': 3.5, 'shed': 3, 'roof': 5, 'kiosk': 3}.get(b, 10)


KIND = {'church': 1, 'cathedral': 1, 'chapel': 1, 'mosque': 2, 'temple': 3, 'shrine': 3, 'office': 4, 'commercial': 4,
        'hotel': 4, 'house': 5, 'detached': 5, 'terrace': 5, 'industrial': 6, 'warehouse': 6, 'roof': 7}


def area_kind(t: dict) -> str | None:
    lu, nat, lei, mm = t.get('landuse'), t.get('natural'), t.get('leisure'), t.get('man_made')
    if mm in ('pier', 'breakwater', 'quay'):
        return 'pier'
    if nat in ('water',) or lu in ('reservoir', 'basin') or t.get('water'):
        return 'water'
    if nat in ('beach', 'sand') or lu == 'sand':
        return 'sand'
    if nat in ('wood', 'scrub') or lu in ('forest', 'orchard', 'vineyard'):
        return 'forest'
    if lei in ('park', 'garden', 'pitch', 'golf_course', 'stadium') or lu in ('grass', 'meadow', 'recreation_ground', 'cemetery', 'village_green') or nat in ('grassland',):
        return 'park'
    if nat in ('bare_rock', 'scree', 'cliff'):
        return 'rock'
    if lu in ('port', 'industrial', 'railway') or t.get('highway') == 'pedestrian' or t.get('place') == 'square':
        return 'paved'
    return None


def bake(tid: str, preview_dir: Path | None) -> dict:
    cfg = CITIES[tid]
    stage = 'route' in cfg
    if stage and 'area' in cfg:
        lat, lon = cfg['area'][0], cfg['area'][1]
    elif stage:
        # A stage: the map covers the whole route (start, sights, finish), centred on it.
        lat = sum(a for a, _ in cfg['route']) / len(cfg['route'])
        lon = sum(b for _, b in cfg['route']) / len(cfg['route'])
    else:
        lat, lon = cfg['center']
    proj = Proj(lat, lon)
    print(f'[{tid}] {lat},{lon}{" stage" if stage else ""}')
    R = (cfg['area'][2] if 'area' in cfg else max(math.hypot(*proj.xz(a, b)) for a, b in cfg['route']) + 700) if stage else 1150
    segs = ovt('theme=transportation/type=segment', llbox(proj, R), 'class, road_flags, connectors, road_surface, names', f'{tid}-segments', "AND subtype = 'road'")
    g = road_graph(segs, proj, cfg.get('prefer', []))
    print(f'    graph {g.number_of_nodes()} nodes, {g.number_of_edges()} edges')
    dem = Dem(14)
    coast = (proj, dem) if cfg.get('coast') else None
    lm_xy = [proj.xz(a, b) for (_, a, b) in cfg['landmarks']]
    if stage:
        cyc = via_route(g, cfg['route'], proj)
        info = {'route': len(cfg['route'])}
        edges = list(zip(cyc, cyc[1:]))
        raw = despur(resample(path_xy(g, cyc), 4.0, closed=False))
    else:
        cyc, info = find_loop(g, cfg, coast, lm_xy, proj)
        edges = list(zip(cyc, cyc[1:] + cyc[:1]))
        raw = cycle_xy(g, cyc)
    # Recentre on the circuit.
    cx, cz = raw.mean(0)
    clat, clon = proj.ll(cx, cz)
    proj = Proj(clat, clon)
    pts = raw - [cx, cz]
    # Per-node attributes along the loop.
    rs = resample(pts, 5.0, closed=not stage)
    seg_attr = []
    acc = [0.0]
    for a, b in edges:
        acc.append(acc[-1] + LineString(edge_xy(g, a, b)).length)
        seg_attr.append(g[a][b])
    total = acc[-1]
    rs_seg = np.linalg.norm((np.roll(rs, -1, 0) if not stage else np.vstack([rs[1:], rs[-1:]])) - rs, axis=1)
    rs_cum = np.concatenate([[0], np.cumsum(rs_seg)])[:-1] * (total / max(rs_seg.sum(), 1e-6))
    half, surf, names = [], [], []
    for s in rs_cum:
        j = min(np.searchsorted(acc, s, side='right') - 1, len(seg_attr) - 1)
        e = seg_attr[j]
        half.append(HALF.get(e['hw'], 7.5))
        sf = e['surface']
        surf.append('cobble' if sf in ('sett', 'cobblestone', 'paving_stones', 'unhewn_cobblestone') else 'dirt' if sf in ('unpaved', 'dirt', 'gravel', 'ground', 'compacted', 'sand') else 'asphalt')
        names.append(e['name'])
    # Real elevation along the loop, smoothed and grade-limited for driving.
    elev = np.array([dem.at(*proj.ll(x, z)) for x, z in rs])
    # Terrain tiles carry junk depths along some shores (thousands of metres below the sea). A road is never under the
    # sea, and a lone sample far off its neighbours is an artefact, not a cliff: clamp, then replace such outliers.
    elev = np.maximum(elev, 0.0 if cfg.get('coast') else elev.min())
    w = 15
    padded = np.concatenate([np.full(w, elev[0]), elev, np.full(w, elev[-1])])
    med = np.array([np.median(padded[i:i + 2 * w + 1]) for i in range(len(elev))])
    elev = np.where(np.abs(elev - med) > 25, med, elev)
    k = 9
    for _ in range(3):
        pad = (np.full(k, elev[0]), np.full(k, elev[-1])) if stage else (elev[-k:], elev[:k])
        elev = np.convolve(np.concatenate([pad[0], elev, pad[1]]), np.ones(2 * k + 1) / (2 * k + 1), mode='same')[k:-k]
    base = float(min(elev.min(), 0.0)) if cfg.get('coast') else float(elev.min())
    # Sectors: the three longest named streets on the circuit.
    runs: list[list] = []
    for i, nme in enumerate(names):
        if runs and runs[-1][0] == nme:
            runs[-1][2] = i
        else:
            runs.append([nme, i, i])
    named = sorted([r for r in runs if r[0]], key=lambda r: r[1] - r[2])[:3]
    sectors = sorted([{'at': round(r[1] / len(rs), 3), 'name': r[0]} for r in named], key=lambda s: s['at'])
    if stage and cfg.get('sights'):
        # A stage's sectors are the places it runs through, named as people know them, where it passes each one.
        sectors = []
        for nme, a, b in cfg['sights']:
            x, z = proj.xz(a, b)
            i = int(np.argmin(((rs - (x, z)) ** 2).sum(1)))
            sectors.append({'at': 0.0 if not sectors else round(i / len(rs), 3), 'name': nme})
        sectors.sort(key=lambda s: s['at'])

    # ---------------- city data around the circuit
    mx = float(np.abs(rs).max())
    near_bb, far_bb = llbox(proj, mx + 450), llbox(proj, mx + 950)
    bld = ovt('theme=buildings/type=building', near_bb, 'class, subtype, height, num_floors, min_height, roof_shape', f'{tid}-buildings')
    parts = ovt('theme=buildings/type=building_part', near_bb, 'height, num_floors, min_height, roof_shape', f'{tid}-parts')
    streets = ovt('theme=transportation/type=segment', near_bb, 'class, road_flags', f'{tid}-streets', "AND subtype = 'road'")
    landuse = ovt('theme=base/type=land_use', far_bb, 'subtype, class', f'{tid}-landuse')
    land = ovt('theme=base/type=land', far_bb, 'subtype, class', f'{tid}-land')
    water = ovt('theme=base/type=water', far_bb, 'subtype, class', f'{tid}-water')
    infra = ovt('theme=base/type=infrastructure', far_bb, 'subtype, class, height', f'{tid}-infra')
    loop_line = LineString(rs if stage else np.vstack([rs, rs[:1]]))
    # A stage keeps the city it runs through: a corridor either side of the route, not the whole square around it.
    corridor = 420 if stage else 1e9
    buildings, other_roads, areas, trees, walls = [], [], [], [], []
    from shapely import wkt as _wkt

    def shapes(row):
        gm = _wkt.loads(row['wkt'])
        return list(gm.geoms) if hasattr(gm, 'geoms') else [gm]

    def P(c):
        return [round(c[0], 1), round(c[1], 1)]

    def local(gm):
        if gm.geom_type == 'Polygon':
            return Polygon([proj.xz(lat, lon) for lon, lat in gm.exterior.coords])
        if gm.geom_type == 'LineString':
            return LineString([proj.xz(lat, lon) for lon, lat in gm.coords])
        if gm.geom_type == 'Point':
            return Point(proj.xz(gm.y, gm.x))
        return None

    clear = 9.5 + RUNOFF + 1.5
    for row in bld + parts:
        for gm in shapes(row):
            poly = local(gm)
            if poly is None or poly.geom_type != 'Polygon' or not poly.is_valid or poly.area < 12:
                continue
            dline = loop_line.distance(poly)
            if dline < clear or dline > corridor:
                continue
            h = row.get('height')
            if h is None and row.get('num_floors'):
                h = float(row['num_floors']) * 3.2 + 1.5
            if h is None:
                h = {'house': 7, 'detached': 7, 'residential': 12, 'apartments': 16, 'commercial': 14, 'retail': 8, 'office': 22,
                     'hotel': 24, 'church': 16, 'cathedral': 28, 'mosque': 14, 'industrial': 10, 'warehouse': 9, 'garage': 3.5}.get(row.get('class') or '', 10)
            kind = KIND.get(row.get('class') or '', 0)
            if (row.get('class') or '') in ('mosque',):
                kind = 2
            ext = list(poly.exterior.coords)[:-1]
            if Polygon(ext).exterior.is_ccw:
                ext = ext[::-1]
            buildings.append([[P(c) for c in ext], round(max(3.0, min(float(h), 830.0)), 1), round(float(row.get('min_height') or 0), 1), kind])
    for row in streets:
        flags = str(row.get('road_flags') or '')
        if 'is_tunnel' in flags:
            continue
        w = {'motorway': 11, 'trunk': 9, 'primary': 8, 'secondary': 7, 'tertiary': 6, 'pedestrian': 5}.get(row.get('class') or '', 4)
        for gm in shapes(row):
            ln = local(gm)
            if ln is not None and ln.geom_type == 'LineString' and loop_line.distance(ln) < corridor:
                other_roads.append([w, [P(c) for c in ln.coords]])
    AREA = {'park': 'park', 'grass': 'park', 'garden': 'park', 'pitch': 'park', 'golf_course': 'park', 'cemetery': 'park', 'meadow': 'park',
            'recreation_ground': 'park', 'village_green': 'park', 'stadium': 'park', 'grassland': 'park',
            'forest': 'forest', 'wood': 'forest', 'scrub': 'forest', 'orchard': 'forest', 'vineyard': 'forest',
            'beach': 'sand', 'sand': 'sand', 'dune': 'sand', 'bare_rock': 'rock', 'scree': 'rock', 'rock': 'rock',
            'pedestrian': 'paved', 'plaza': 'paved', 'port': 'paved', 'industrial': 'paved', 'railway': 'paved', 'parking': 'paved',
            'pier': 'pier', 'breakwater': 'pier', 'quay': 'pier', 'dock': 'pier'}
    for rows in (landuse, land, water, infra):
        for row in rows:
            cls, sub = row.get('class') or '', row.get('subtype') or ''
            for gm in shapes(row):
                shp = local(gm)
                if shp is None:
                    continue
                if shp.geom_type == 'Point':
                    if cls == 'tree' and loop_line.distance(shp) > 14:
                        trees.append(P(shp.coords[0]))
                    continue
                if cls == 'tree_row' and shp.geom_type == 'LineString':
                    for d in np.arange(0, shp.length, 9):
                        q = shp.interpolate(d)
                        if loop_line.distance(q) > 14:
                            trees.append(P(q.coords[0]))
                    continue
                if cls in ('city_wall',) or (cfg.get('wall') and cls in ('wall',) and shp.length > 200):
                    walls.append([P(c) for c in shp.coords] if shp.geom_type == 'LineString' else [P(c) for c in shp.exterior.coords])
                    continue
                if rows is water:
                    if shp.geom_type == 'Polygon' and sub not in ('ocean',):
                        areas.append(['water', [P(c) for c in shp.exterior.coords]])
                    continue
                kind = AREA.get(cls) or AREA.get(sub)
                if kind and shp.geom_type == 'Polygon':
                    areas.append([kind, [P(c) for c in shp.exterior.coords]])
                elif kind == 'pier' and shp.geom_type == 'LineString':
                    areas.append(['pier', [P(c) for c in shp.buffer(4, cap_style=2).exterior.coords]])

    # A stage keeps land use only where it shows: the textured middle of the map, parks and woods along the route,
    # and all water (sea, rivers and lakes decide where the city may stand).
    if stage:
        from shapely.geometry import box as _box
        mid = _box(-2900, -2900, 2900, 2900)

        def shows(a) -> bool:
            k, ring = a
            if k == 'water' or len(ring) < 3:
                return True
            poly = Polygon(ring)
            if not poly.is_valid:
                return True
            return poly.intersects(mid) or (k in ('park', 'forest') and loop_line.distance(poly) < 700)
        areas = [a for a in areas if shows(a)]

    # ---------------- terrain (real elevation) on a grid denser near the circuit
    # (a stage crosses the whole map: a finer, nearly even grid, ~35 m, so coastal flats and hillsides survive)
    E = cfg.get('terrain', 7000)
    N = 361 if stage else 161
    warp = 1.2 if stage else 1.8
    zt = 13 if E > 6000 else 14
    dem2 = Dem(zt) if zt != 14 else dem
    heights = []
    for j in range(N):
        v = (j / (N - 1)) * 2 - 1
        z = math.copysign(abs(v) ** warp, v) * E / 2
        for i in range(N):
            u = (i / (N - 1)) * 2 - 1
            x = math.copysign(abs(u) ** warp, u) * E / 2
            h = (dem if max(abs(x), abs(z)) < 1500 else dem2).at(*proj.ll(x, z))
            # Junk depths along some shores (thousands of metres): the sea floor here never needs to be deeper than 60 m.
            h = max(h, -60.0)
            heights.append(int(round((h - base) * 10)))

    landmarks = []
    for (name, a, b) in cfg['landmarks']:
        x, z = proj.xz(a, b)
        landmarks.append([name, round(x, 1), round(z, 1), round(dem.at(a, b) - base, 1)])

    out = {
        'id': tid, 'center': [round(clat, 6), round(clon, 6)], 'base': round(base, 1),
        'attribution': '© OpenStreetMap contributors (ODbL) · Elevation: AWS Terrain Tiles',
        'loop': {'length': round(float(rs_seg.sum())), 'sectors': sectors, 'info': info},
        'terrain': {'extent': E, 'n': N, 'warp': warp, 'h': heights},
        'buildings': buildings, 'roads': other_roads, 'areas': areas, 'trees': trees[:4000], 'walls': walls, 'landmarks': landmarks,
    }
    out = compact(out)
    (ROOT / 'public' / 'maps').mkdir(parents=True, exist_ok=True)
    (ROOT / 'public' / 'maps' / f'{tid}.json').write_text(json.dumps(out, separators=(',', ':')))
    track = {
        'center': [round(clat, 6), round(clon, 6)],
        'path': [round(float(v), 1) for p in rs for v in p],
        'elev': [round(float(h - base), 1) for h in elev],
        'half': half, 'surface': surf, 'sectors': sectors,
    }
    if stage:
        track['open'] = True
    print(f'    {len(buildings)} buildings, {len(other_roads)} roads, {len(areas)} areas, {len(trees)} trees, lap {out["loop"]["length"]} m')
    if preview_dir:
        draw_preview(preview_dir / f'{tid}.png', rs, buildings, other_roads, areas, landmarks, heights, N, E, warp)
    return track


def compact(out: dict) -> dict:
    """Shrink a city file for phones: clip areas to the playable surroundings, simplify outlines."""
    from shapely.geometry import box
    R = max(abs(v) for b in out['buildings'] for p in b[0] for v in p) if out['buildings'] else 2000.0
    clip = box(-R - 500, -R - 500, R + 500, R + 500)

    def pts(g):
        return [[round(x, 1), round(z, 1)] for x, z in g]
    areas = []
    for kind, ring in out['areas']:
        if len(ring) < 3:
            continue
        poly = Polygon(ring)
        if not poly.is_valid:
            poly = poly.buffer(0)
        poly = poly.intersection(clip).simplify(1.5, preserve_topology=True)
        for g in (poly.geoms if hasattr(poly, 'geoms') else [poly]):
            if g.geom_type == 'Polygon' and g.area >= 50:
                areas.append([kind, pts(g.exterior.coords)])
    out['areas'] = areas
    blds = []
    for ring, h, mh, kind in out['buildings']:
        poly = Polygon(ring).simplify(0.5, preserve_topology=True)
        # Whole districts mis-tagged as one building (e.g. a walled old town) are not buildings.
        if poly.geom_type == 'Polygon' and 12 <= poly.area <= 120000:
            ext = list(poly.exterior.coords)[:-1]
            blds.append([pts(ext), h, mh, kind])
    out['buildings'] = blds
    out['roads'] = [[w, pts(LineString(line).simplify(1.0).coords)] for w, line in out['roads'] if len(line) >= 2]
    return out


def draw_preview(path: Path, rs, buildings, roads, areas, landmarks, heights, N, E, warp) -> None:
    S = 1000
    span = 3000.0
    im = Image.new('RGB', (S, S), (40, 44, 52))
    d = ImageDraw.Draw(im)
    tr = lambda x, z: ((x / span + 0.5) * S, (z / span + 0.5) * S)  # noqa: E731
    # Sea / low ground from the terrain grid.
    for j in range(N):
        v = (j / (N - 1)) * 2 - 1
        z = math.copysign(abs(v) ** warp, v) * E / 2
        for i in range(N):
            u = (i / (N - 1)) * 2 - 1
            x = math.copysign(abs(u) ** warp, u) * E / 2
            if abs(x) > span / 2 or abs(z) > span / 2:
                continue
            h = heights[j * N + i] / 10
            px, py = tr(x, z)
            col = (30, 80, 140) if h <= 0.5 else (60 + min(int(h), 120), 70 + min(int(h), 100), 60)
            d.rectangle([px - 6, py - 6, px + 6, py + 6], fill=col)
    colors = {'park': (70, 140, 70), 'forest': (40, 100, 50), 'sand': (220, 200, 140), 'water': (40, 110, 190), 'pier': (150, 150, 150), 'paved': (120, 120, 120), 'rock': (110, 100, 90)}
    for kind, xy in areas:
        if len(xy) >= 3:
            d.polygon([tr(*p) for p in xy], fill=colors.get(kind, (90, 90, 90)))
    for w, xy in roads:
        d.line([tr(*p) for p in xy], fill=(170, 170, 170), width=max(1, int(w / 3)))
    for ring, h, _mh, _k in buildings:
        c = 120 + min(int(h * 2), 130)
        d.polygon([tr(*p) for p in ring], fill=(c, c - 20, c - 40))
    loop = [tr(*p) for p in rs] + [tr(*rs[0])]
    d.line(loop, fill=(255, 60, 120), width=6)
    d.ellipse([loop[0][0] - 8, loop[0][1] - 8, loop[0][0] + 8, loop[0][1] + 8], fill=(255, 255, 255))
    for name, x, z, _y in landmarks:
        px, py = tr(x, z)
        d.ellipse([px - 10, py - 10, px + 10, py + 10], fill=(255, 210, 63))
        d.text((px + 12, py - 6), name, fill=(255, 255, 255))
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)


def write_tracks(tracks: dict[str, dict]) -> None:
    f = ROOT / 'src' / 'data' / 'realTracks.ts'
    existing = {}
    if f.exists():
        txt = f.read_text()
        start = txt.find('/*DATA*/')
        if start >= 0:
            existing = json.loads(txt[start + 8: txt.rfind('/*END*/')])
    existing.update(tracks)
    body = json.dumps(existing, separators=(',', ':'))
    f.write_text(
        '// GENERATED by tools/maps/bake.py — real-world circuits from OpenStreetMap (© OpenStreetMap contributors, ODbL)\n'
        '// and AWS Terrain Tiles. Coordinates in metres: x east, z south; elevation above the local base.\n'
        'export interface RealTrack {\n'
        '  center: [number, number];\n  path: number[];\n  elev: number[];\n  half: number[];\n'
        "  surface: ('asphalt' | 'cobble' | 'dirt')[];\n  sectors: { at: number; name: string }[];\n"
        '  /** A point-to-point stage (start and finish at the two ends of the path) instead of a loop. */\n  open?: boolean;\n}\n'
        f'export const REAL_TRACKS: Record<string, RealTrack> = /*DATA*/{body}/*END*/ as Record<string, RealTrack>;\n')


def main() -> None:
    args = sys.argv[1:]
    preview = None
    if '--preview' in args:
        i = args.index('--preview')
        preview = Path(args[i + 1])
        del args[i:i + 2]
    if '--compact' in args:
        for f in sorted((ROOT / 'public' / 'maps').glob('*.json')):
            d = compact(json.loads(f.read_text()))
            f.write_text(json.dumps(d, separators=(',', ':')))
            print(f'{f.name}: {f.stat().st_size // 1024} KB')
        return
    ids = args or list(CITIES)
    out = {}
    for tid in ids:
        try:
            out[tid] = bake(tid, preview)
        except Exception as e:  # noqa: BLE001 - report and continue with the next city
            print(f'[{tid}] FAILED: {e}', file=sys.stderr)
    write_tracks(out)


if __name__ == '__main__':
    main()
