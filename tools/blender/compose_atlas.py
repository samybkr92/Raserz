"""Assemble facade tiles rendered by facades.py into the per-city atlases (system Python, needs Pillow)."""
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from kit import ATLAS_COLS, ATLAS_ROWS, FACADE_TILES, TILE_PX  # noqa: E402

out, city = sys.argv[1], sys.argv[2]
tmp = os.path.join(out, '_tiles')
for mode, suffix, q in (('color', 'facade', 88), ('lit', 'lit', 85), ('rough', 'rough', 85)):
    atlas = Image.new('RGB', (ATLAS_COLS * TILE_PX, ATLAS_ROWS * TILE_PX))
    for (col, row) in FACADE_TILES:
        im = Image.open(os.path.join(tmp, f'{city}-{mode}-{col}-{row}.png')).convert('RGB').resize((TILE_PX, TILE_PX), Image.LANCZOS)
        atlas.paste(im, (col * TILE_PX, row * TILE_PX))
    if mode == 'rough':
        atlas = atlas.convert('L')
    atlas.save(os.path.join(out, f'{city}_{suffix}.webp'), quality=q)
