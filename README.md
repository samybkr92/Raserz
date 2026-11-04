# Raserz

Arcade street racing in 31 real places on six continents. Leo or Eva wants to be the greatest driver:
beat 20 rivals one by one (each joins your crew), then face Samy in Algiers and in Bejaia. 19 real cars
(no logos, their own names), 25 Power-Up Pods, Signature Ultimates, cups, a World Cup and Horsepower
Leagues. Runs in the browser on PC, tablet and phone and installs like an app (PWA).

## Play / develop

```bash
bun install        # or: npm install
bun run dev        # dev server on http://localhost:3000
bun run test       # unit + race-simulation tests
bun run build      # production build in dist/
bunx vite preview  # serve the production build on http://localhost:4173
```

Graphics: Settings → Low / Medium / High / Ultra (Ultra adds live car reflections, the wet-road mirror and 4K
shadows; the resolution adapts to hold a steady frame rate, and if the GPU still struggles at the lowest
resolution the game redraws the mirror and reflections less often, then turns off ambient occlusion, then
updates shadows every other frame). Press **F3** in a race for frame rate, frame time,
resolution scale, draw calls and triangles.

Driving line: Settings → Off / Braking zones / Full line. Chevrons on the racing line turn red where you need to
lift or brake. Rainy tracks have standing water: deep puddles cut grip at speed, so read the road.

Shadow rival: every track you finish teaches Raserz your line. In quick races one rival, shown as Shadow,
drives it back at you.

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
| Rewind (hold, 3 per race) | Backspace | View / Share | — |
| Camera | C | R3 | — |
| Pause / Back | Esc | Start / B | ❚❚ |
| Photo mode | Pause → Photo mode, then drag / arrows, wheel / Q E, Enter saves | Right stick, A saves | — |

Menus are fully navigable with D-pad/arrows; LB/RB switch tabs.

## Game systems (per the design document)

- **Race formats:** Standard (12 cars, 2 laps), Elimination (last place out every 15 s),
  Chronometer (solo lap, checkpoint gates add time), Boss 1v1, tournament heats.
- **Power-Up Pods (25):** `src/data/powerups.ts`, behaviour in `src/game/pods.ts`.
- **Signature Ultimates (22):** 5 s, once per lap, re-arm on the line — `src/game/ultimates.ts`. On a
  point-to-point stage they come back every 3 km instead (Samy's Time Stop every 6 km).
- **Stages:** Algiers, Bejaia, Munich and Rio are point-to-point runs through the real city, about 10 min in a 250 HP car
  and 6 min in a 1000 HP one (a stage is one run; the HUD names the sight you are passing).
  Algiers (23.7 km): Bouzaréah and its observatory high over the bay, Notre-Dame d'Afrique, the Bab El Oued
  seafront, the Kasbah, the Front de Mer arcades, the Telemly hill road, Maqam Echahid, the Jardin d'Essai,
  the Sablettes, and the finish at Djamaa El Djazair. Bejaia (23 km, at sunset): Yemma Gouraya, the Route de
  Boulimat above the sea, the hill villages (Tala Merkha, Ighil Ouazzoug, Iryahen), the bay at Sidi Ali Lebhar, the
  length of the port, Rue de la Liberté and Boulevard Amirouche through the French town, the Place du 1er Novembre
  balcony and Brise de Mer. Munich (25.8 km): the
  cushion arena at Fröttmaning, Leopoldstraße and the Siegestor, Odeonsplatz, the Isartor, Maximilianstraße,
  the Friedensengel, the Isar by the Deutsches Museum, Stachus, Königsplatz and the Olympiapark. Rio (26 km):
  São Conrado and the Niemeyer cliff road, Leblon, the Lagoa under Corcovado, Ipanema, Arpoador, the whole of
  Copacabana's Avenida Atlântica, Leme, Botafogo and Praia Vermelha under the Sugarloaf. Routes are set by
  waypoints in `tools/maps/bake.py` (`route`, `sights`) and baked onto the real road network.
- **Story:** Leo and Eva share one career. 29 chapters, one per place, in four power classes: 20 end
  in a 1v1 with a rival who then joins the crew (and can be driven), 9 in an elimination showdown.
  Then Samy: Algiers (medium-hard) and the final test in Bejaia (very hard, the only race ever run
  there) — `src/data/campaign.ts`. Beating him gives his Phantom Stage 3 (one headlight lit).
- **Cars:** 19 real cars, independent of the drivers, bought as the story reaches each class —
  `src/data/roster.ts`, models from `tools/blender/import_car.py` (credits in
  `public/models/cars/CREDITS.txt`). Drivers have four outfits each (1 free, 2 coins, 1 diamonds).
- **Samy:** Time Stop (rivals, traps and missiles frozen 5 s; monochrome-cyan screen with a ticking clock) on a decision tree (missile intercept, apex freeze, final-lap clutch), 0.5 s
  ticking/cyan-headlight warning — a shield raised in that window blocks the freeze.
  He only races a fully upgraded 1000 HP car (1200 HP).
- **Tournaments:** five continental cups over each continent's places, Intercontinental Cup of
  Champions, 16-player World Cup, Apex HP Leagues (4/6/8/10 tracks, 10-8-6-5-4-3-2-1).
- **Economy:** classes 250/500/750/1000 HP, 4 upgrades × 5 levels, shop, cosmetics, Chrono Glow.
- **Trophy Archive:** 3D hall with badges, cups, crowns, league cups and career stats.
- **Driver paddock & hub:** every driver has a pit-garage bay and is busy with their own thing in
  motion capture (sim rig, heavy bag, DJ set, tyre pressures, fencing, an interview, hoops, coffee...)
  with a car parked beside them; the camera glides along the bays as you browse drivers
  (`tools/blender/paddock.py`, `src/gfx/showroom.ts`). The hub sits on top of it: black rounded
  cards, a row of picture tiles for the modes, the driver's name large, no emoji. Settings include
  touch steering: drag or tilt (motion sensors).
- **Atmospheres (Master Spec §4):** every track has its own time of day (night, sunset, golden hour,
  sunrise, midday, afternoon, dusk, morning, snow day), sky, fog depth, colour grade and weather (rain,
  snow, sand, dust, confetti, cherry/marigold petals, mist, sea spray). Night/dusk tracks get street
  lamps, lantern strings, neon billboards, diner signs, tunnel gantries, torches or papel-picado garlands,
  with glow pools and wet-road light streaks; high-gloss clear-coat car paint, head/tail lights and
  tail-light streaks; lens flare, heat haze and god rays where the spec calls for them —
  `src/data/atmosphere.ts`, `src/gfx/trackLights.ts`, `src/gfx/weather.ts`. On wet tracks at high quality the road
  mirrors the cars, lamps and neon (`src/gfx/wetMirror.ts`); cars spit twin tailpipe flames under boost (and pop on
  lift-off) and throw sparks; the barriers carry black "<PLACE> GP" boards.
- **HUD:** LAP and RANK boxes top-left, minimap bottom-left, a round speedometer with a turbo arc bottom-right, the
  nitro button (three charges) and the ultimate top-right, pods top-centre (`src/ui/hud.ts`).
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
| `src/core/` | Profile/save, story progress, crew, shop, tournament engine (pure logic) |
| `src/game/` | Track geometry, kart physics, race controller, pods, ultimates, AI |
| `src/gfx/` | Renderer, track/terrain/landmarks, karts, effects, menu showrooms |
| `src/ui/` | HUD, menus, focus navigation |
| `src/net/` | Online rooms (PeerJS) and the race snapshot/control wire format |
| `tools/maps/bake.py` | Real-world circuits: finds (or routes through chosen waypoints) a loop of real streets per city and bakes city data (`public/maps/`, `src/data/realTracks.ts`) |
| `tools/blender/` | Headless Blender: hero props (`props.py`), the buggy + driver (`buggy.py`, `racer.py`), per-city facade kits rendered to atlases (`facades.py`), the real buildings rebuilt with them (`city.py`), the menu workshop (`garage.py`), the animated pit-garage bays (`paddock.py`, `paddock_kit.py`) and the people: a MakeHuman importer (`human.py`, data via `tools/fetch_makehuman.sh`), the drivers' looks (`people.py`), hero portraits (`portrait.py`), trackside fans (`crowd.py`), the seated buggy driver (`driver.py`) and motion-capture clips from Quaternius' CC0 Universal Animation Library retargeted onto them (`mocap.py`, data in `UAL_DIR`); the scenes' surfaces use Poly Haven CC0 textures (`surfaces.py`, `tools/fetch_polyhaven.sh`); imported Sketchfab cars (`import_car.py`) |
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
