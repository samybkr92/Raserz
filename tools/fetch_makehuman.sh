#!/usr/bin/env bash
# Downloads the MakeHuman data that tools/blender/human.py builds the drivers from (~1.1 GB), into MH_DIR.
#   - MPFB2 from extensions.blender.org: only its data/ folder is extracted (base mesh, targets, rigs, weights);
#     no add-on code is installed or run.
#   - CC0 / CC-BY asset packs from makehumancommunity.org (credits: public/models/paddock/LICENSE.txt).
# Then: MH_DIR=... blender -b --python tools/blender/paddock.py -- public/models/paddock
set -euo pipefail
MH_DIR="${MH_DIR:-$HOME/mh}"
mkdir -p "$MH_DIR/zips"
cd "$MH_DIR/zips"

MPFB_SHA=c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad
[ -f mpfb.zip ] || curl -fsSL -o mpfb.zip "https://extensions.blender.org/download/sha256:$MPFB_SHA/add-on-mpfb-v2.0.18.zip"
echo "$MPFB_SHA  mpfb.zip" | sha256sum -c -

for p in makehuman_system_assets shirts01 pants01 shoes01 hair01 skins01 dress01 skirts01; do
  [ -f "$p.zip" ] || curl -fsSL -o "$p.zip" "https://files.makehumancommunity.org/asset_packs/$p/${p}_cc0.zip"
done
for p in shirts03 pants02; do
  [ -f "$p.zip" ] || curl -fsSL -o "$p.zip" "https://files.makehumancommunity.org/asset_packs/$p/${p}_ccby.zip"
done

cd "$MH_DIR"
python3 -I - <<'EOF'
import os, zipfile
safe = lambda names: [n for n in names if not n.startswith('/') and '..' not in n]
z = zipfile.ZipFile('zips/mpfb.zip')
for n in safe(z.namelist()):
    if n.startswith('data/') and not n.endswith('.py'):
        z.extract(n, 'mpfb')
for f in sorted(os.listdir('zips')):
    if f != 'mpfb.zip':
        z = zipfile.ZipFile(os.path.join('zips', f))
        for n in safe(z.namelist()):
            z.extract(n, 'assets')
print('MakeHuman data ready in', os.getcwd())
EOF
