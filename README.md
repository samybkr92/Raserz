# Raserz: Arena Clash

Cartoon kart racing with drifts, boosts, items and a unique superpower for every racer.
Runs in the browser on PC, tablet and phone, and installs like an app (PWA) — no app store needed.

## Play / develop

```bash
npm install
npm run dev       # local dev server
npm run build     # production build in dist/
npm run preview   # serve the production build
```

## Install on a device

- **iPhone / iPad (Safari):** Share → Add to Home Screen
- **Android (Chrome):** ⋮ → Install app
- **PC (Chrome / Edge):** install icon in the address bar

Once installed it runs full screen and works offline.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | ← → / A D | Left stick / D-pad | Drag left side |
| Gas / Brake | ↑ ↓ / W S | RT / LT (or A / B) | Auto / ▼ |
| Drift | Space / Shift | RB / LB | DRIFT |
| Item | E / F | X | 🎁 |
| Superpower | Q / R | Y | ⚡ |
| Pause | Esc / P | Start | ❚❚ |

Menus are fully navigable with a gamepad (D-pad + A/B).

## Adding content

Everything is data-driven:

- **Racers** — `src/content.ts` → `DRIVERS` (colors, stats, power)
- **Superpowers / items** — `src/content.ts` → `POWERS`, `ITEMS`; behavior in `src/race.ts` (`usePower`, `useItem`)
- **Maps** — `src/tracks.ts` → `TRACKS`: a loop of `[x, z]` control points, a palette, boost pads and item rows.
  Corners too tight for the barriers are smoothed automatically (`src/path.ts`).

## Deploy (free)

`.github/workflows/deploy.yml` publishes to GitHub Pages on every push to `main`.
Enable it once in the repo: **Settings → Pages → Source: GitHub Actions**.

## Code map

| File | Role |
|---|---|
| `src/main.ts` | Game flow, menus, main loop |
| `src/race.ts` | Race rules: items, powers, collisions, standings |
| `src/kart.ts` | Kart model + arcade physics (grip, drift mini-turbo, boosts) |
| `src/ai.ts` | AI drivers |
| `src/track.ts` | Track mesh, scenery, position queries |
| `src/input.ts` | Keyboard, gamepad, touch |
| `src/scene.ts` | Renderer, sky, lights, chase camera |
| `src/hud.ts` | HUD and minimap |
| `src/audio.ts` | Synthesized engine, effects and music |
