#!/usr/bin/env bash
# Downloads the Poly Haven (CC0) surfaces used by tools/blender/surfaces.py into PH_DIR and makes the 512 px
# neutral detail / normal / roughness maps it reads. Ids and tile sizes: surfaces.KINDS.
set -euo pipefail
PH_DIR="${PH_DIR:-$HOME/ph/tex}"
RAW="$(dirname "$PH_DIR")/raw"
mkdir -p "$PH_DIR" "$RAW"
python3 -I - "$PH_DIR" "$RAW" <<'EOF'
import json, os, subprocess, sys
import numpy as np
from PIL import Image
out, raw = sys.argv[1], sys.argv[2]
ids = {'plaster': 'white_plaster_02', 'wood': 'wood_planks', 'furniture': 'wood_table_001', 'log': 'bark_brown_02',
       'roof': 'clay_roof_tiles_02', 'fabric': 'rough_linen', 'stone': 'sandstone_blocks_08', 'rock': 'rock_wall_13',
       'brick': 'red_brick_03', 'grass': 'leafy_grass', 'metal': 'metal_plate', 'thatch': 'thatch_roof_angled',
       'marble': 'marble_01', 'tile': 'floor_tiles_06', 'terracotta': 'terracotta_floor_tiles', 'paving': 'pavement_02',
       'concrete': 'concrete_floor_02', 'sand': 'coast_sand_01'}
get = lambda url: subprocess.run(['curl', '-fsS', '-m', '60', url], capture_output=True, check=True).stdout
for kind, pid in ids.items():
    files = json.loads(get(f'https://api.polyhaven.com/files/{pid}'))
    for key, m in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')):
        dst = os.path.join(raw, f'{kind}_{m}.jpg')
        if not os.path.exists(dst):
            subprocess.run(['curl', '-fsS', '-m', '120', '-o', dst, files[key]['1k']['jpg']['url']], check=True)
    im = Image.open(os.path.join(raw, f'{kind}_diff.jpg')).convert('RGB').resize((512, 512), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    lum = a @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    det = np.clip(lum / max(lum.mean(), 1e-3) * 0.85, 0, 1)
    Image.fromarray((det * 255).astype(np.uint8), 'L').convert('RGB').save(os.path.join(out, f'{kind}_diff.jpg'), quality=88)
    for m in ('nor', 'rough'):
        Image.open(os.path.join(raw, f'{kind}_{m}.jpg')).convert('RGB').resize((512, 512), Image.LANCZOS).save(
            os.path.join(out, f'{kind}_{m}.jpg'), quality=90)
    print('ok', kind, pid)
EOF
