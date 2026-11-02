// Characters and cars (Raserz GDD, story edition). Characters have no nationality: each is defined by what they do.
// Cars are a separate collection: any driver races any car the player owns.
import type { PowerClass } from './economy';

export type UltimateId =
  | 'time-stop' | 'quantum-shrink' | 'tectonic-slam' | 'bass-drop' | 'sandstorm-shield' | 'repulsor-ramp'
  | 'bramble-trap' | 'airtime-surge' | 'plunder-aura' | 'phosphor-trail' | 'mirage-clone' | 'echo-blast'
  | 'spectral-chain' | 'hydro-surge' | 'wind-cutter' | 'drone-escort' | 'hyper-draft' | 'optical-glitch'
  | 'tesla-tether' | 'zero-g' | 'shadow-void' | 'solar-flare';

export interface DriverDef {
  id: string;
  name: string;
  stat: number; // 350..385 rating (AI race simulation)
  /** Hero (Leo / Eva, the player), rival tiers, or the boss. */
  tier: 'Hero' | 'Starter' | 'C' | 'B' | 'A' | 'S' | 'Boss';
  /** What they're doing in the paddock. */
  activity: string;
  ultimate: UltimateId;
  ultimateName: string;
  ultimateDesc: string;
  /** Racer model (public/models/chars/racer-<model>.glb). */
  model: string;
  colors: { paint: number; accent: number; glow: number };
}

export interface CarDef {
  id: string;
  name: string;
  /** Model in public/models/cars (tools/blender/import_car.py). */
  body: string;
  /** Engine class it comes with (engine swaps can raise it). */
  cls: PowerClass;
  price: { coins: number; gold?: number };
  /** Handling personality on top of the power class (speed: top-speed factor, weight: mass in bumps). */
  feel: { accel: number; handling: number; weight: number; speed?: number };
  /** Factory paint, instead of the model's own colour (a paint finish cosmetic still overrides it). */
  paint?: number;
  /** Factory finish of that paint. */
  finish?: { roughness: number; metalness: number; clearcoat: number };
  /** The boss's car: never sold. */
  boss?: true;
}

/** The two playable heroes share one career; rivals are the 20 drivers they beat on the way to Samy. */
export const HEROES = ['leo', 'eva'] as const;
export type HeroId = typeof HEROES[number];

export const DRIVERS: DriverDef[] = [
  { id: 'leo', name: 'Leo', stat: 360, tier: 'Hero', activity: 'Working on the car',
    ultimate: 'airtime-surge', ultimateName: 'Airtime Surge', ultimateDesc: 'Rocket glider wings fly straight over turns and hazards.',
    model: 'character-male-a', colors: { paint: 0x1f4fd8, accent: 0xffffff, glow: 0x6ad0ff } },
  { id: 'eva', name: 'Eva', stat: 360, tier: 'Hero', activity: 'Working on the car',
    ultimate: 'airtime-surge', ultimateName: 'Airtime Surge', ultimateDesc: 'Rocket glider wings fly straight over turns and hazards.',
    model: 'character-female-a', colors: { paint: 0xd81f4f, accent: 0xffffff, glow: 0xff8ac8 } },
  { id: 'teko', name: 'Teko', stat: 350, tier: 'Starter', activity: 'Running laps on a sim-racing rig',
    ultimate: 'quantum-shrink', ultimateName: 'Quantum Shrink', ultimateDesc: 'Shrinks nearby rivals by 50%: slower and squishable.',
    model: 'character-male-a', colors: { paint: 0xff3b6b, accent: 0xffffff, glow: 0xff7ac8 } },
  { id: 'rook', name: 'Rook', stat: 350, tier: 'Starter', activity: 'Pushing a stack of tyres across the pit',
    ultimate: 'tectonic-slam', ultimateName: 'Tectonic Slam', ultimateDesc: 'A 5s earthquake cracks the asphalt and distorts rival steering.',
    model: 'character-male-c', colors: { paint: 0xd23b2b, accent: 0x2b2b3a, glow: 0xffb347 } },
  { id: 'mila', name: 'Mila', stat: 350, tier: 'Starter', activity: 'Dancing to the DJ set',
    ultimate: 'bass-drop', ultimateName: 'Bass Drop', ultimateDesc: 'Sonic blasts disable rival power-ups and push nearby cars away.',
    model: 'character-female-a', colors: { paint: 0x2f6bff, accent: 0xff4f8b, glow: 0x7fd8ff } },
  { id: 'ox', name: 'Ox', stat: 355, tier: 'C', activity: 'Boxing a heavy bag',
    ultimate: 'repulsor-ramp', ultimateName: 'Repulsor Ramp', ultimateDesc: 'Reflects missiles and launches rammed cars like a jump ramp.',
    model: 'character-male-e', colors: { paint: 0x3a3f4a, accent: 0x38bdf8, glow: 0x38bdf8 } },
  { id: 'gena', name: 'Gena', stat: 355, tier: 'C', activity: 'Checking tyre pressures',
    ultimate: 'bramble-trap', ultimateName: 'Bramble Trap', ultimateDesc: 'Vine roots burst across the road, capping rival top speed.',
    model: 'character-female-b', colors: { paint: 0x2fa84f, accent: 0x8a5a2b, glow: 0x9dff6a } },
  { id: 'amine', name: 'Amine', stat: 360, tier: 'B', activity: 'Chatting with the crew from a stool',
    ultimate: 'sandstorm-shield', ultimateName: 'Sandstorm Shield', ultimateDesc: 'Swirling dust absorbs projectiles and blinds followers.',
    model: 'character-male-d', colors: { paint: 0xc8442b, accent: 0x1f7a4a, glow: 0x38bdf8 } },
  { id: 'dread', name: 'Dread', stat: 360, tier: 'B', activity: 'Sledgehammer workout on a truck tyre',
    ultimate: 'plunder-aura', ultimateName: 'Plunder Aura', ultimateDesc: 'Locks rival power-ups and drains half their boost meter.',
    model: 'character-male-b', colors: { paint: 0x4a3a2a, accent: 0xb0b7c3, glow: 0xff5a1f } },
  { id: 'vera', name: 'Vera', stat: 360, tier: 'B', activity: 'Unpacking a crate of new parts',
    ultimate: 'phosphor-trail', ultimateName: 'Phosphor Trail', ultimateDesc: 'An igniting chemical strip sets rival tires ablaze.',
    model: 'character-female-c', colors: { paint: 0x10b981, accent: 0x2b2b3a, glow: 0x34d399 } },
  { id: 'ramzi', name: 'Ramzi', stat: 360, tier: 'B', activity: 'Briefing the mechanics',
    ultimate: 'mirage-clone', ultimateName: 'Mirage Clone', ultimateDesc: 'Holographic decoys absorb homing missiles and confuse rivals.',
    model: 'character-male-d', colors: { paint: 0x0ea5e9, accent: 0x1f6b4a, glow: 0x7affe0 } },
  { id: 'echo', name: 'Echo', stat: 360, tier: 'A', activity: 'Leaning on the pit wall, watching the track',
    ultimate: 'echo-blast', ultimateName: 'Echo Blast', ultimateDesc: 'Absorbs all damage, then releases it as a shockwave.',
    model: 'character-female-d', colors: { paint: 0x2b8a3e, accent: 0x38bdf8, glow: 0xff4f4f } },
  { id: 'kayo', name: 'Kayo', stat: 368, tier: 'A', activity: 'Picking tools off the workbench',
    ultimate: 'spectral-chain', ultimateName: 'Spectral Chain', ultimateDesc: 'Tethers to the car ahead and siphons its top speed.',
    model: 'character-male-a', colors: { paint: 0x2a1446, accent: 0xff7a1f, glow: 0xff7ac8 } },
  { id: 'cruz', name: 'Cruz', stat: 368, tier: 'A', activity: 'Warming up with jump drills',
    ultimate: 'hydro-surge', ultimateName: 'Hydro-Surge', ultimateDesc: 'A water surge behind makes rivals hydroplane.',
    model: 'character-male-c', colors: { paint: 0x1fbf6a, accent: 0x38bdf8, glow: 0x3fd0ff } },
  { id: 'taro', name: 'Taro', stat: 368, tier: 'A', activity: 'Fencing practice',
    ultimate: 'wind-cutter', ultimateName: 'Wind Cutter', ultimateDesc: 'Wind blades slice hazards ahead and boost momentum.',
    model: 'character-male-e', colors: { paint: 0xd21f2b, accent: 0xf8fafc, glow: 0xffffff } },
  { id: 'skye', name: 'Skye', stat: 368, tier: 'A', activity: 'Sketching car designs',
    ultimate: 'drone-escort', ultimateName: 'Drone Escort', ultimateDesc: 'Attack drones shield her car and zap the nearest drivers.',
    model: 'character-female-e', colors: { paint: 0xe8eefc, accent: 0x2f4bff, glow: 0x7fb4ff } },
  { id: 'vali', name: 'Vali', stat: 375, tier: 'S', activity: 'Giving an interview',
    ultimate: 'hyper-draft', ultimateName: 'Hyper-Draft Tunnel', ultimateDesc: 'A warp tunnel ahead gives massive forward acceleration.',
    model: 'character-male-f', colors: { paint: 0xf2f2f2, accent: 0x06b6d4, glow: 0x7affff } },
  { id: 'zane', name: 'Zane', stat: 375, tier: 'S', activity: 'Shooting hoops',
    ultimate: 'optical-glitch', ultimateName: 'Optical Glitch', ultimateDesc: 'Cloaks the car and erases its HUD markers to break locks.',
    model: 'character-male-b', colors: { paint: 0x111122, accent: 0x00ffd0, glow: 0x00ffd0 } },
  { id: 'blitz', name: 'Blitz', stat: 375, tier: 'S', activity: 'Coffee break',
    ultimate: 'tesla-tether', ultimateName: 'Tesla Tether', ultimateDesc: 'Electrifies nearby cars: the further they get, the slower they move.',
    model: 'character-male-d', colors: { paint: 0x0284c7, accent: 0x1a1426, glow: 0x7af0ff } },
  { id: 'luna', name: 'Luna', stat: 375, tier: 'S', activity: 'Taking photos of the cars',
    ultimate: 'zero-g', ultimateName: 'Zero-G Bubble', ultimateDesc: 'Lifts nearby cars into zero gravity with no traction.',
    model: 'character-female-f', colors: { paint: 0x3f7fff, accent: 0xffffff, glow: 0xc8b4ff } },
  { id: 'nyx', name: 'Nyx', stat: 375, tier: 'S', activity: 'Holding a work lamp over an engine',
    ultimate: 'shadow-void', ultimateName: 'Shadow Void', ultimateDesc: 'Phases into a ghost dimension: invulnerable to walls and items.',
    model: 'character-female-c', colors: { paint: 0x1a1426, accent: 0xb01f3a, glow: 0x9b5cff } },
  { id: 'sol', name: 'Sol', stat: 375, tier: 'S', activity: 'On the phone with a sponsor',
    ultimate: 'solar-flare', ultimateName: 'Solar Flare', ultimateDesc: 'A blinding solar flash whites out rival screens.',
    model: 'character-male-e', colors: { paint: 0xf43f5e, accent: 0x1f3a8a, glow: 0x38bdf8 } },
  { id: 'samy', name: 'Samy', stat: 385, tier: 'Boss', activity: 'Arms folded beside his M3, sizing up the field',
    ultimate: 'time-stop', ultimateName: 'Time Stop', ultimateDesc: 'Freezes all rivals, projectiles and traps in time while Samy speeds ahead.',
    model: 'character-male-b', colors: { paint: 0x1b2a6b, accent: 0x9b5cff, glow: 0x3ff2ff } },
];

export const CARS: CarDef[] = [
  // 250 HP class
  { id: 'rotary-kaze', name: 'Rotary Kaze', body: 'real_rx7', cls: 250, paint: 0xcc0a1b, price: { coins: 0 }, feel: { accel: 1.08, handling: 1.08, weight: 0.92, speed: 1.04 } },
  { id: 'highline-67', name: 'Highline \'67', body: 'real_impala', cls: 250, paint: 0x1e293b, price: { coins: 18000 }, feel: { accel: 1.02, handling: 0.98, weight: 1.15, speed: 1.02 } },
  { id: 'featherlight', name: 'Featherlight S1', body: 'real_elise', cls: 250, paint: 0x059669, price: { coins: 22000 }, feel: { accel: 1.09, handling: 1.12, weight: 0.85, speed: 1.03 } },
  { id: 'conquer-pickup', name: 'Conquer Pickup', body: 'real_conquer', cls: 250, paint: 0x2563eb, price: { coins: 16000 }, feel: { accel: 1.01, handling: 0.98, weight: 1.2, speed: 1.0 } },
  { id: 'ridgeback', name: 'Ridgeback Lifted', body: 'real_lifted', cls: 250, paint: 0x334155, price: { coins: 24000 }, feel: { accel: 1.0, handling: 0.98, weight: 1.25, speed: 1.0 } },
  // 500 HP class
  { id: 'shinobi-gt', name: 'Shinobi GT', body: 'real_r34', cls: 500, paint: 0x1d4ed8, price: { coins: 70000 }, feel: { accel: 1.04, handling: 1.05, weight: 1.0, speed: 1.02 } },
  { id: 'hikari-ns', name: 'Hikari NS', body: 'real_nsx', cls: 500, paint: 0xc80d1e, price: { coins: 75000 }, feel: { accel: 1.03, handling: 1.08, weight: 0.92, speed: 1.01 } },
  { id: 'klassik-turbo', name: 'Klassik Turbo', body: 'real_930', cls: 500, paint: 0x94a3b8, price: { coins: 80000 }, feel: { accel: 1.07, handling: 0.98, weight: 0.95, speed: 1.03 } },
  { id: 'fluegel-coupe', name: 'Fl\u00fcgel Coup\u00e9', body: 'real_300sl', cls: 500, paint: 0xcbd5e1, price: { coins: 65000, gold: 250 }, feel: { accel: 1.0, handling: 1.02, weight: 1.05, speed: 1.0 } },
  { id: 'bergwerk', name: 'Bergwerk 4x4', body: 'real_gclass', cls: 500, paint: 0x111827, price: { coins: 85000 }, feel: { accel: 0.97, handling: 0.95, weight: 1.4, speed: 0.95 } },
  // 750 HP class
  { id: 'kaiser-sedan', name: 'Kaiser Sport Sedan', body: 'real_m3', cls: 750, paint: 0x0284c7, price: { coins: 220000 }, feel: { accel: 1.05, handling: 1.05, weight: 1.05, speed: 1.02 } },
  { id: 'stallion-gt', name: 'Stallion GT', body: 'real_gt500', cls: 750, paint: 0x1e3a8a, price: { coins: 240000 }, feel: { accel: 1.08, handling: 1.0, weight: 1.1, speed: 1.04 } },
  { id: 'bastion', name: 'Bastion', body: 'real_king', cls: 750, paint: 0x27272a, price: { coins: 260000 }, feel: { accel: 0.98, handling: 0.95, weight: 1.5, speed: 0.94 } },
  { id: 'ringmeister', name: 'Ringmeister V10', body: 'real_r8', cls: 750, paint: 0x06b6d4, price: { coins: 280000, gold: 700 }, feel: { accel: 1.06, handling: 1.07, weight: 1.0, speed: 1.03 } },
  // 1000 HP class
  { id: 'vortex-16', name: 'Vortex 16', body: 'real_veyron', cls: 1000, paint: 0x0f172a, price: { coins: 600000, gold: 1500 }, feel: { accel: 1.08, handling: 1.03, weight: 1.1, speed: 1.06 } },
  { id: 'centauro', name: 'Centauro', body: 'real_centenario', cls: 1000, paint: 0x18181b, price: { coins: 650000, gold: 1600 }, feel: { accel: 1.07, handling: 1.06, weight: 1.0, speed: 1.05 } },
  { id: 'millennium', name: 'Millennium Concept', body: 'real_terzo', cls: 1000, paint: 0x7c3aed, price: { coins: 700000, gold: 1800 }, feel: { accel: 1.06, handling: 1.08, weight: 0.95, speed: 1.04 } },
  { id: 'spectre-one', name: 'Spectre One', body: 'real_one1', cls: 1000, paint: 0xe2e8f0, price: { coins: 750000, gold: 2000 }, feel: { accel: 1.09, handling: 1.05, weight: 0.98, speed: 1.06 } },
  // The boss's stage 3 M3: one of a kind (it's the prize for beating him in Bejaia).
  { id: 'phantom-s3', name: 'Phantom Stage 3', body: 'real_m3s3', cls: 1000, price: { coins: 0 }, boss: true, paint: 0x16171a,
    finish: { roughness: 0.55, metalness: 0.35, clearcoat: 0.25 }, feel: { accel: 1.12, handling: 1.1, weight: 1.0, speed: 1.07 } },
];

export const driverById = (id: string): DriverDef => DRIVERS.find((d) => d.id === id)!;
export const carById = (id: string): CarDef => CARS.find((c) => c.id === id)!;
export const isHero = (id: string): boolean => (HEROES as readonly string[]).includes(id);
/** The 20 rivals (story order) — everyone but the heroes and Samy. */
export const RIVALS = DRIVERS.filter((d) => d.tier !== 'Hero' && d.tier !== 'Boss').map((d) => d.id);
export const STARTER_CAR = 'rotary-kaze';
export const BOSS_CAR = 'phantom-s3';
