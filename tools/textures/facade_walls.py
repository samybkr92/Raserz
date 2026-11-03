#!/usr/bin/env python3
"""Wall surfaces for the building facade shader (src/gfx/facade.ts): six Poly Haven CC0 textures packed into a
3 x 2 atlas (diffuse, OpenGL normal, roughness), 512 px per material.

Order (atlas index): 0 stucco, 1 limestone blocks, 2 red brick, 3 concrete, 4 facade tiles, 5 painted plaster.
Usage: python3 tools/textures/facade_walls.py   -> public/env/tex/facade_walls_{diff,nor,rough}.webp
"""
import io
import json
import os
import urllib.request

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'env', 'tex')
IDS = ['white_stucco', 'white_sandstone_blocks_02', 'red_bricks_04', 'concrete_wall_008', 'rectangular_facade_tiles', 'painted_plaster_wall']
TILE = 512
MAPS = {'diff': 'Diffuse', 'nor': 'nor_gl', 'rough': 'Rough'}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'raserz-build'}), timeout=120) as r:
        return r.read()


def main():
    sheets = {k: Image.new('RGB', (TILE * 3, TILE * 2)) for k in MAPS}
    for i, pid in enumerate(IDS):
        files = json.loads(get(f'https://api.polyhaven.com/files/{pid}'))
        for key, name in MAPS.items():
            url = files[name]['1k']['jpg']['url']
            im = Image.open(io.BytesIO(get(url))).convert('RGB').resize((TILE, TILE), Image.LANCZOS)
            sheets[key].paste(im, ((i % 3) * TILE, (i // 3) * TILE))
        print('ok', pid)
    for key, im in sheets.items():
        im.save(os.path.join(OUT, f'facade_walls_{key}.webp'), quality=90)
    print('wrote', OUT)


if __name__ == '__main__':
    main()
