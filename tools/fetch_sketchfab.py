#!/usr/bin/env python3
"""Downloads the Sketchfab source models used by tools/blender/import_car.py into SKF_DIR (default ~/skf).

Needs a (free) Sketchfab API token in the SKETCHFAB_API_TOKEN environment variable. Each model lands in
SKF_DIR/<uid>/model.glb with meta.json (title, author, licence, page) for public/models/cars/CREDITS.txt.

Usage: tools/fetch_sketchfab.py [uid ...]   (no arguments: every model import_car.CARS uses)
"""
import json
import os
import re
import subprocess
import sys

SKF = os.environ.get('SKF_DIR', os.path.expanduser('~/skf'))
TOKEN = os.environ.get('SKETCHFAB_API_TOKEN', '')


def api(path):
    r = subprocess.run(['curl', '-fsS', '-m', '60', '-H', f'Authorization: Token {TOKEN}',
                        'https://api.sketchfab.com/v3/' + path], capture_output=True)
    if r.returncode:
        raise RuntimeError(f'{path}: {r.stderr.decode()[:200]}')
    return json.loads(r.stdout)


def fetch(uid):
    d = os.path.join(SKF, uid)
    if os.path.exists(os.path.join(d, 'model.glb')):
        return
    os.makedirs(d, exist_ok=True)
    m = api(f'models/{uid}')
    meta = {'uid': uid, 'name': m['name'], 'author': m['user']['displayName'], 'username': m['user']['username'],
            'license': (m.get('license') or {}).get('label'), 'faces': m['faceCount'],
            'url': f"https://sketchfab.com/3d-models/{m['slug']}-{uid}" if m.get('slug') else m['viewerUrl']}
    with open(os.path.join(d, 'meta.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    url = api(f'models/{uid}/download')['glb']['url']
    subprocess.run(['curl', '-fsS', '-m', '600', '-o', os.path.join(d, 'model.glb'), url], check=True)
    print('ok', uid, meta['name'], meta['license'])


if __name__ == '__main__':
    if not TOKEN:
        sys.exit('Set SKETCHFAB_API_TOKEN (sketchfab.com > Settings > Password & API).')
    uids = sys.argv[1:]
    if not uids:
        src = open(os.path.join(os.path.dirname(__file__), 'blender', 'import_car.py')).read()
        uids = re.findall(r"uid='([0-9a-f]{32})'", src)
    for u in uids:
        fetch(u)
