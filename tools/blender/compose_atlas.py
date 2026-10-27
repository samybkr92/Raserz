"""Assemble facade tiles rendered by facades.py into the per-city atlases (system Python, needs Pillow)."""
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from kit import ATLAS_COLS, ATLAS_ROWS, FACADE_TILES, TILE_PX  # noqa: E402

out, city = sys.argv[1], sys.argv[2]
tmp = os.path.join(os.path.dirname(__file__), 'cache', 'tiles')
def atlas(mode):
    im = Image.new('RGB', (ATLAS_COLS * TILE_PX, ATLAS_ROWS * TILE_PX))
    for (col, row) in FACADE_TILES:
        t = Image.open(os.path.join(tmp, f'{city}-{mode}-{col}-{row}.png')).convert('RGB').resize((TILE_PX, TILE_PX), Image.LANCZOS)
        im.paste(t, (col * TILE_PX, row * TILE_PX))
    return im


atlas('color').save(os.path.join(out, f'{city}_facade.webp'), quality=88)
atlas('lit').save(os.path.join(out, f'{city}_lit.webp'), quality=85)
# Three.js reads roughness from G; the wall mask (which texels take the building tint) rides in R.
rough = atlas('rough').convert('L')
mask = atlas('mask').convert('L')
Image.merge('RGB', (mask, rough, Image.new('L', rough.size, 0))).save(os.path.join(out, f'{city}_rough.webp'), quality=90)
