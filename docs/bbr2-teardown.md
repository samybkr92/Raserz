# Beach Buggy Racing 2 — how it works (design teardown)

Reference for building Raserz: Arena Clash. This covers **systems and mechanics only** —
ideas and rules, which aren't copyrightable. Raserz uses none of BBR2's code, art,
models, audio, names or text.

Sources: the community wiki (beachbuggyracing2.fandom.com, via its public API) and
Vector Unit's public pages. Numbers are community-reported and approximate.

## 1. Technology

| | BBR2 | Raserz today | Raserz target |
|---|---|---|---|
| Engine | Vector Engine (in-house, C++) | Three.js (WebGL) | Three.js |
| Physics | **NVIDIA PhysX** — real rigid bodies, suspension, air time | Flat 2D arcade model | Raycast suspension, elevation, jumps, air control |
| Art | Hand-modeled cars, characters, props | Primitive shapes | Real 3D models (CC0 + custom generated) |
| Platforms | Native apps on stores + consoles | Browser / PWA | Browser / PWA (installable, free) |

The physics is the biggest feel difference: BBR2 buggies bounce on suspension, catch air off
ramps and land with weight. A flat-ground arcade model can't feel like that.

## 2. Core race loop

- 8 racers, 3 laps (configurable in custom races).
- Pick up **powerups from floating bubbles** on the track.
- **Two powerup slots.** A collected powerup **charges for a few seconds** before it can fire
  (Epic ones ~6.5 s). Holding two lets you combo (e.g. Shield + attack).
- Getting hit = **"bust"**: the driver is thrown out of the car, flies, lands, and drives on.
  Some effects only slow/disrupt instead (Donut Tires, Haze of Confusion).
- **Driver special ability**: one per driver, **charges ~10 s, usable once per race**,
  slot in the top-left corner.
- Drifting and boost pads give speed; shortcuts and jumps reward track knowledge.

## 3. Powerups — 46+ in 3 tiers × 7 types

Tiers: **Common** (15), **Rare** (16, max level 11), **Epic** (16). Each is unlocked at a player level.

| Type | What it does | Examples (tier) |
|---|---|---|
| Boosts | Speed for you | Boost Juice (C), Angry Bull (R), Rocket Boost, Warp Speed, Police Chase (E) |
| Projectiles | Fired straight forward/back | Firework, Freeze Ray, Remote Control (C), Fireball, Earth Strike, Dodgeball Fury, Ball 'n' Chain (R), Barrage (E) |
| Seekers | Home in on a target | Tiki Seeker, Lightning Strike, Tornado (R), Hydra, Chain Lightning (E) |
| Hazards | Dropped on the track | Oil Slick, Jacks, Spring, Fake, Mystery Crate, Junk in the Trunk (C), Angry Bees, Double Fake (R) |
| Globals | Affect everyone / everyone ahead | Dyn-O-Mite, Lunar Gravity, Big Tires, Haze of Confusion (C), Earthquake, Tunnel Vision (R), Donut Tires (E) |
| Defense | Protect you | Shield (R), Cure, Jammer, Tesla Coil, Trampoline, Power Vacuum, Untouchable (E) |
| Winner Whackers | Target the leader | Pickpocket (R), Big Bang, Death Bat (E) |

**Scaling by level** — powerups get stronger as you upgrade them, e.g.:
- Boost Juice: Stage 1 = 4 s / +30 km/h → +1 s and +3 km/h per stage.
- Shield: Stage 1 = 1 block → +1 block every 2 stages (50 % extra-block chance on odd stages).

### The deck
You don't get random items from the whole pool: you build a **powerup deck** (a chosen subset).
Bubbles on the track hand out powerups **from your deck**. This is the key strategic layer —
your deck + your driver's ability is your "build".

## 4. Drivers — 16, each with a unique once-per-race ability

Ability types: **speed** (boost + damaging trail), **attack** (bust others), **effect**
(disrupt control/vision), **protect** (dodge everything).

Examples of the patterns (described generically):
- Speed + harmful trail (fire trail that slows, flower trail that slows)
- Speed + "ram" aura (anyone touched gets launched or busted)
- Autopilot along the racing line (no powerups while active)
- Lift off into the air to dodge, then glide fast
- Teleport-swap with the racer ahead
- Radius bounce / shockwave
- Disrupting steering of nearby racers ("dance" wobble)
- Blinding curse (can't see the screen)
- Bombs / scattered bouncing balls / random hazard drops behind
- Barrage of projectiles forward
- Ghost mode through cars and obstacles

Drivers are recruited via **driver challenges**, events, or bought with gems. Each has
**outfits** unlocked by **missions** (e.g. "hit 100 opponents with your ability",
"activate it from last place on the final lap and win").

## 5. Cars

- ~9 car bodies (buggy, monster truck, sports car, rover, etc.), bought with gems.
- Stats: **speed, acceleration, handling, strength** — each upgraded with coins.
- **Body Shop**: paint colors (free classic set + premium), gradients, decals — coins/gems.

## 6. Progression & economy

- **Player level** unlocks powerups (Level 1 → 15+).
- **Coins** (upgrades), **Gems** (premium: cars, drivers, cosmetics).
- **Crates** after placing 1st–3rd: Wood → Bronze → Silver → Gold → Crystal / Epic, plus
  event crates. Contain **powerup cards**, coins, sometimes gems. Opening takes time
  (timer, skippable with gems).
- **Powerup upgrades** = cards + coins (Epic stage costs: 1 800 → 4 000 → 9 000 → 20 500).

## 7. Modes

- **Adventure** — story map of events: races, championships, drift attacks, special rules.
- **Championships** — multi-race cups with points.
- **Drift Attack** — score-attack drifting.
- **Custom race** — pick powerups, rules, laps.
- **Online** — live tournaments and competitions; split-screen on consoles.

## 8. Tracks — ~28 themed environments

Beach, pirate bay, gold-rush mine, jungle temple, swamp, city strip, stadium, desert,
volcano, snow, Mars, biodome, glacier, haunted valley, mushroom cave, dino jungle,
plus event tracks with loops. Tracks have **elevation, jumps, shortcuts, water, hazards**.

---

## What this means for Raserz (gap analysis of v1)

| Area | v1 | Needed to reach BBR2-level |
|---|---|---|
| Driving feel | Flat-ground arcade | Suspension + elevation + jumps + air control + landing weight |
| Getting hit | Spin-out | **Bust**: driver ejected, flies, recovers |
| Items | 4 random items, 1 slot | **2 slots, charge time, deck of your choice**, 7 types, upgrade levels |
| Ability | Refilling power meter | Choose: BBR-style once-per-race (10 s charge) or our meter (Raserz twist) |
| Visuals | Primitive shapes | Modeled cars/characters/props, bloom, richer scenery |
| Tracks | 2 flat loops | Hills, ramps, shortcuts, hazards, more themes |
| Meta | None | Garage, car stats/upgrades, coins/gems, crates, level unlocks, missions |
| Modes | Single race | Adventure map, cups, drift attack, custom, online |
