# World Buggy Racing

Arcade buggy racing around the world: 22 drivers from 22 countries, signature cars and home
circuits, 25 Power-Up Pods, 22 Signature Ultimates, a 313-race campaign, cups, a World Cup and
Horsepower Leagues. Runs in the browser on PC, tablet and phone and installs like an app (PWA).

## Play / develop

```bash
npm install
npm run dev        # dev server
npm test           # unit + race-simulation tests
npm run build      # production build in dist/
npm run preview    # serve the production build
```

Install on a device: Safari → Share → Add to Home Screen · Chrome → ⋮ → Install app.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | ← → / A D | Left stick / D-pad | Drag left side |
| Gas / Brake | ↑ ↓ / W S | RT / LT (A / B) | Auto / ▼ |
| Drift | Space | RB | DRIFT |
| Nitro | Shift | LB | N2O |
| Power-up | E | X | 🎁 |
| Ultimate | Q | Y | ⚡ |
| Pause / Back | Esc | Start / B | ❚❚ |

Menus are fully navigable with D-pad/arrows; LB/RB switch tabs.

## Game systems (per the design document)

- **Race formats:** Standard (8 drivers, 2 laps), Elimination (last place out every 15 s),
  Chronometer (solo lap, checkpoint gates add time), Boss 1v1, tournament heats.
- **Power-Up Pods (25):** `src/data/powerups.ts`, behaviour in `src/game/pods.ts`.
- **Signature Ultimates (22):** 5 s, once per lap, re-arm on the line — `src/game/ultimates.ts`.
- **Harmony:** signature car or home track (Lv1), both (Lv2: halo + golden rims).
- **Samy:** Time Stop (rivals, traps and missiles frozen 5 s; monochrome-cyan screen with a ticking clock) on a decision tree (missile intercept, apex freeze, final-lap clutch), 0.5 s
  ticking/cyan-headlight warning — a shield raised in that window blocks the freeze.
  Unlock early from Section 16 or in Section 20 with a fully upgraded 1000 HP car (1200 HP).
- **Campaign:** 20 sections, 4 power classes, 313 races — `src/data/campaign.ts`.
- **Tournaments:** continental cups (incl. Africa's 5-car wildcard heat), Intercontinental Cup of
  Champions, 16-player World Cup, Apex HP Leagues (4/6/8/10 tracks, 10-8-6-5-4-3-2-1).
- **Economy:** classes 250/500/750/1000 HP, 4 upgrades × 5 levels, shop, cosmetics, Chrono Glow.
- **Trophy Archive:** 3D hall with badges, cups, crowns, league cups and career stats.
- **Driver paddock & hub:** every driver has a plot in their country's setting doing a local
  tradition on a loop (mint tea in Marrakech, kendo in Tokyo, chaabi on the mandole in Algiers, a
  pub bar in London, Naadam archery, a Bedouin coffee majlis, flamenco, pizza tossing, ...) with
  their car parked beside them; the camera glides along the promenade as you browse drivers
  (`tools/blender/paddock.py`, `src/gfx/showroom.ts`). The hub sits on top of it: black rounded
  cards, a row of picture tiles for the modes, the driver's name large, no emoji. Settings include
  touch steering: drag or tilt (motion sensors).
- **Atmospheres (Master Spec §4):** every track has its own time of day (night, sunset, golden hour,
  sunrise, midday, afternoon, dusk, morning, snow day), sky, fog depth, colour grade and weather (rain,
  snow, sand, dust, confetti, cherry/marigold petals, mist, sea spray). Night/dusk tracks get street
  lamps, lantern strings, neon billboards, diner signs, tunnel gantries, torches or papel-picado garlands,
  with glow pools and wet-road light streaks; high-gloss clear-coat car paint, head/tail lights and
  tail-light streaks; lens flare, heat haze and god rays where the spec calls for them —
  `src/data/atmosphere.ts`, `src/gfx/trackLights.ts`, `src/gfx/weather.ts`.
- **Online (free):** host a room, friends join with a 5-digit code (keypad works on gamepad and
  touch). Up to 8 humans plus AI fill, Standard or Elimination, any track and HP class. Peer-to-peer
  WebRTC via the free public PeerJS signalling server — no game server, no accounts, no cost. The host
  runs the race; guests send controls and receive 20 Hz snapshots. A guest who drops is taken over by
  the AI; if the host leaves, the room closes. Some strict corporate/mobile networks block direct
  WebRTC connections (there is no paid relay server).

## Code map

| Path | Role |
|---|---|
| `src/data/` | Roster, tracks, pods, economy, campaign (all data-driven) |
| `src/core/` | Profile/save, unlocks, harmony, tournament engine (pure logic) |
| `src/game/` | Track geometry, kart physics, race controller, pods, ultimates, AI |
| `src/gfx/` | Renderer, track/terrain/landmarks, karts, effects, menu showrooms |
| `src/ui/` | HUD, menus, focus navigation |
| `src/net/` | Online rooms (PeerJS) and the race snapshot/control wire format |
| `tools/maps/bake.py` | Real-world circuits: finds (or routes through chosen waypoints) a loop of real streets per city and bakes city data (`public/maps/`, `src/data/realTracks.ts`) |
| `tools/blender/` | Headless Blender: hero props (`props.py`), the buggy + driver (`buggy.py`, `racer.py`), per-city facade kits rendered to atlases (`facades.py`), the real buildings rebuilt with them (`city.py`), the menu workshop (`garage.py`), the 22 animated driver plots (`paddock.py`, `paddock_kit.py`) and the people: a MakeHuman importer (`human.py`, data via `tools/fetch_makehuman.sh`), the 22 drivers' looks (`people.py`), trackside fans (`crowd.py`), the seated buggy driver (`driver.py`) and motion-capture clips from Quaternius' CC0 Universal Animation Library retargeted onto them (`mocap.py`, data in `UAL_DIR`); the scenes' surfaces use Poly Haven CC0 textures (`surfaces.py`, `tools/fetch_polyhaven.sh`); imported Sketchfab cars (`import_car.py`) |
| `tests/` | Logic, every pod/ultimate, every track and mode simulated |

## Assets & licences

- Maps: streets, buildings, land use and trees © OpenStreetMap contributors (ODbL), via the Overture Maps
  Foundation release 2026-10-21.0; elevation from AWS Terrain Tiles (Mapzen terrarium). Baked by `tools/maps/bake.py`.
- Buggy, driver, palms, boats, lamps, port cranes, containers, spectators, Maqam Echahid and the facade kits:
  modelled for this game in Blender (`tools/blender/`).
- Cars `kit_*` / `real_*`: Sketchfab models (CC-BY 4.0), credited in `public/models/cars/CREDITS.txt`; imported with
  `tools/blender/import_car.py` (sources via `tools/fetch_sketchfab.py`, needs `SKETCHFAB_API_TOKEN`).
- Remaining 3D props: Kenney (CC0) — `public/models/LICENSES.txt`.
- Textures & HDRI skies: Poly Haven (CC0) — `public/env/LICENSE.txt`.

## Deploy (free)

`.github/workflows/deploy.yml` publishes to GitHub Pages on pushes to `main`
(Settings → Pages → Source: GitHub Actions).
