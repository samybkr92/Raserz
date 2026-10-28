// Drivers, signature cars, continents — per the World Buggy Racing GDD (section 2).

export type Continent = 'africa' | 'americas' | 'asia' | 'europe';
export type UltimateId =
  | 'time-stop' | 'quantum-shrink' | 'tectonic-slam' | 'bass-drop' | 'sandstorm-shield' | 'repulsor-ramp'
  | 'bramble-trap' | 'airtime-surge' | 'plunder-aura' | 'phosphor-trail' | 'mirage-clone' | 'echo-blast'
  | 'spectral-chain' | 'hydro-surge' | 'wind-cutter' | 'drone-escort' | 'hyper-draft' | 'optical-glitch'
  | 'tesla-tether' | 'zero-g' | 'shadow-void' | 'solar-flare';

/** How a driver is obtained. Prices come from the campaign map (GDD 5.2) / economy table (GDD 7.1). */
export type Acquire =
  | { kind: 'starter' }
  | { kind: 'shop'; coins: number; gold: number; unlockSection: number }
  | { kind: 'boss' };

export interface DriverDef {
  id: string;
  name: string;
  stat: number; // 350..385 tier rating
  tier: 'Starter' | 'C' | 'B' | 'A' | 'S' | 'Boss';
  carId: string;
  homeTrack: string;
  country: string;
  flag: string;
  continent: Continent;
  ultimate: UltimateId;
  ultimateName: string;
  ultimateDesc: string;
  acquire: Acquire;
  /** Index into the Kenney mini-character set (placeholder until custom models). */
  model: string;
  colors: { paint: number; accent: number; glow: number };
}

export interface CarDef {
  id: string;
  name: string;
  /** Model in public/models/cars: buggy* are built by tools/blender/buggy.py, kit_* imported by tools/blender/import_car.py. */
  body: string;
  /** Handling personality on top of the power class. */
  feel: { accel: number; handling: number; weight: number };
  /** Factory paint, instead of the driver's colour (a paint finish cosmetic still overrides it). */
  paint?: number;
}

export const CONTINENTS: Record<Continent, { name: string; icon: string }> = {
  africa: { name: 'Africa', icon: '🌍' },
  americas: { name: 'Americas', icon: '🌎' },
  asia: { name: 'Asia', icon: '🌏' },
  europe: { name: 'Europe', icon: '🇪🇺' },
};

const shop = (coins: number, gold: number, unlockSection: number): Acquire => ({ kind: 'shop', coins, gold, unlockSection });

export const DRIVERS: DriverDef[] = [
  { id: 'samy', name: 'Samy', stat: 385, tier: 'Boss', carId: 'chrono-phantom', homeTrack: 'algiers', country: 'Algeria', flag: '🇩🇿', continent: 'africa',
    ultimate: 'time-stop', ultimateName: 'Time Stop', ultimateDesc: 'Freezes all rivals, projectiles and traps in time while Samy speeds ahead.',
    acquire: { kind: 'boss' }, model: 'character-male-b', colors: { paint: 0x1b2a6b, accent: 0x9b5cff, glow: 0x3ff2ff } },
  { id: 'teko', name: 'Teko', stat: 350, tier: 'Starter', carId: 'atom-runner', homeTrack: 'tokyo', country: 'Japan', flag: '🇯🇵', continent: 'asia',
    ultimate: 'quantum-shrink', ultimateName: 'Quantum Shrink', ultimateDesc: 'Shrinks nearby rivals by 50%: slower and squishable.',
    acquire: { kind: 'starter' }, model: 'character-male-a', colors: { paint: 0xff3b6b, accent: 0xffffff, glow: 0xff7ac8 } },
  { id: 'rook', name: 'Rook', stat: 350, tier: 'Starter', carId: 'titan-breaker', homeTrack: 'rocky', country: 'Canada', flag: '🇨🇦', continent: 'americas',
    ultimate: 'tectonic-slam', ultimateName: 'Tectonic Slam', ultimateDesc: 'A 5s earthquake cracks the asphalt and distorts rival steering.',
    acquire: { kind: 'starter' }, model: 'character-male-c', colors: { paint: 0xd23b2b, accent: 0x2b2b3a, glow: 0xffb347 } },
  { id: 'mila', name: 'Mila', stat: 350, tier: 'Starter', carId: 'sonic-pulse', homeTrack: 'london', country: 'UK', flag: '🇬🇧', continent: 'europe',
    ultimate: 'bass-drop', ultimateName: 'Bass Drop', ultimateDesc: 'Sonic blasts disable rival power-ups and push nearby cars away.',
    acquire: { kind: 'starter' }, model: 'character-female-a', colors: { paint: 0x2f6bff, accent: 0xff4f8b, glow: 0x7fd8ff } },
  { id: 'amine', name: 'Amine', stat: 360, tier: 'B', carId: 'atlas-nomad', homeTrack: 'marrakech', country: 'Morocco', flag: '🇲🇦', continent: 'africa',
    ultimate: 'sandstorm-shield', ultimateName: 'Sandstorm Shield', ultimateDesc: 'Swirling dust absorbs projectiles and blinds followers.',
    acquire: shop(75000, 250, 7), model: 'character-male-d', colors: { paint: 0xc8442b, accent: 0x1f7a4a, glow: 0xffc46b } },
  { id: 'ox', name: 'Ox', stat: 355, tier: 'C', carId: 'juggernaut', homeTrack: 'autobahn', country: 'Germany', flag: '🇩🇪', continent: 'europe',
    ultimate: 'repulsor-ramp', ultimateName: 'Repulsor Ramp', ultimateDesc: 'Reflects missiles and launches rammed cars like a jump ramp.',
    acquire: shop(75000, 250, 6), model: 'character-male-e', colors: { paint: 0x3a3f4a, accent: 0xffd23f, glow: 0xffd23f } },
  { id: 'gena', name: 'Gena', stat: 355, tier: 'C', carId: 'bio-tracker', homeTrack: 'jungle', country: 'Costa Rica', flag: '🇨🇷', continent: 'americas',
    ultimate: 'bramble-trap', ultimateName: 'Bramble Trap', ultimateDesc: 'Vine roots burst across the road, capping rival top speed.',
    acquire: shop(25000, 100, 5), model: 'character-female-b', colors: { paint: 0x2fa84f, accent: 0x8a5a2b, glow: 0x9dff6a } },
  { id: 'puck', name: 'Puck', stat: 355, tier: 'C', carId: 'bounce-jumper', homeTrack: 'outback', country: 'Australia', flag: '🇦🇺', continent: 'asia',
    ultimate: 'airtime-surge', ultimateName: 'Airtime Surge', ultimateDesc: 'Rocket glider wings fly straight over turns and hazards.',
    acquire: shop(25000, 100, 4), model: 'character-male-f', colors: { paint: 0xff9a1f, accent: 0x2b6bff, glow: 0xffd23f } },
  { id: 'dread', name: 'Dread', stat: 360, tier: 'B', carId: 'iron-marauder', homeTrack: 'cape', country: 'South Africa', flag: '🇿🇦', continent: 'africa',
    ultimate: 'plunder-aura', ultimateName: 'Plunder Aura', ultimateDesc: 'Locks rival power-ups and drains half their boost meter.',
    acquire: shop(75000, 250, 8), model: 'character-male-b', colors: { paint: 0x4a3a2a, accent: 0xb0b7c3, glow: 0xff5a1f } },
  { id: 'vera', name: 'Vera', stat: 360, tier: 'B', carId: 'toxic-hazard', homeTrack: 'steppe', country: 'Mongolia', flag: '🇲🇳', continent: 'asia',
    ultimate: 'phosphor-trail', ultimateName: 'Phosphor Trail', ultimateDesc: 'An igniting chemical strip sets rival tires ablaze.',
    acquire: shop(75000, 250, 9), model: 'character-female-c', colors: { paint: 0x8aff3a, accent: 0x2b2b3a, glow: 0xb4ff3a } },
  { id: 'ramzi', name: 'Ramzi', stat: 360, tier: 'B', carId: 'dune-raider', homeTrack: 'riyadh', country: 'Saudi Arabia', flag: '🇸🇦', continent: 'asia',
    ultimate: 'mirage-clone', ultimateName: 'Mirage Clone', ultimateDesc: 'Holographic decoys absorb homing missiles and confuse rivals.',
    acquire: shop(75000, 250, 10), model: 'character-male-d', colors: { paint: 0xe8c07a, accent: 0x1f6b4a, glow: 0x7affe0 } },
  { id: 'echo', name: 'Echo', stat: 360, tier: 'A', carId: 'acoustic-beast', homeTrack: 'simien', country: 'Ethiopia', flag: '🇪🇹', continent: 'africa',
    ultimate: 'echo-blast', ultimateName: 'Echo Blast', ultimateDesc: 'Absorbs all damage, then releases it as a shockwave.',
    acquire: shop(200000, 600, 11), model: 'character-female-d', colors: { paint: 0x2b8a3e, accent: 0xffd23f, glow: 0xff4f4f } },
  { id: 'kayo', name: 'Kayo', stat: 368, tier: 'A', carId: 'ghost-stalker', homeTrack: 'fiesta', country: 'Mexico', flag: '🇲🇽', continent: 'americas',
    ultimate: 'spectral-chain', ultimateName: 'Spectral Chain', ultimateDesc: 'Tethers to the car ahead and siphons its top speed.',
    acquire: shop(200000, 600, 12), model: 'character-male-a', colors: { paint: 0x2a1446, accent: 0xff7a1f, glow: 0xff7ac8 } },
  { id: 'cruz', name: 'Cruz', stat: 368, tier: 'A', carId: 'tide-cutter', homeTrack: 'rio', country: 'Brazil', flag: '🇧🇷', continent: 'americas',
    ultimate: 'hydro-surge', ultimateName: 'Hydro-Surge', ultimateDesc: 'A water surge behind makes rivals hydroplane.',
    acquire: shop(200000, 600, 13), model: 'character-male-c', colors: { paint: 0x1fbf6a, accent: 0xffd23f, glow: 0x3fd0ff } },
  { id: 'taro', name: 'Taro', stat: 368, tier: 'A', carId: 'ronin-blade', homeTrack: 'great-wall', country: 'China', flag: '🇨🇳', continent: 'asia',
    ultimate: 'wind-cutter', ultimateName: 'Wind Cutter', ultimateDesc: 'Wind blades slice hazards ahead and boost momentum.',
    acquire: shop(200000, 600, 14), model: 'character-male-e', colors: { paint: 0xd21f2b, accent: 0xffd23f, glow: 0xffffff } },
  { id: 'skye', name: 'Skye', stat: 368, tier: 'A', carId: 'skyline-sentinel', homeTrack: 'riviera', country: 'France', flag: '🇫🇷', continent: 'europe',
    ultimate: 'drone-escort', ultimateName: 'Drone Escort', ultimateDesc: 'Attack drones shield her car and zap the nearest drivers.',
    acquire: shop(200000, 600, 15), model: 'character-female-e', colors: { paint: 0xe8eefc, accent: 0x2f4bff, glow: 0x7fb4ff } },
  { id: 'vali', name: 'Vali', stat: 375, tier: 'S', carId: 'aero-jetstrider', homeTrack: 'dubai', country: 'UAE', flag: '🇦🇪', continent: 'asia',
    ultimate: 'hyper-draft', ultimateName: 'Hyper-Draft Tunnel', ultimateDesc: 'A warp tunnel ahead gives massive forward acceleration.',
    acquire: shop(500000, 1500, 16), model: 'character-male-f', colors: { paint: 0xf2f2f2, accent: 0xd4a017, glow: 0x7affff } },
  { id: 'zane', name: 'Zane', stat: 375, tier: 'S', carId: 'cyber-spectre', homeTrack: 'grand-canyon', country: 'USA', flag: '🇺🇸', continent: 'americas',
    ultimate: 'optical-glitch', ultimateName: 'Optical Glitch', ultimateDesc: 'Cloaks the car and erases its HUD markers to break locks.',
    acquire: shop(500000, 1500, 17), model: 'character-male-b', colors: { paint: 0x111122, accent: 0x00ffd0, glow: 0x00ffd0 } },
  { id: 'blitz', name: 'Blitz', stat: 375, tier: 'S', carId: 'volt-charger', homeTrack: 'colosseum', country: 'Italy', flag: '🇮🇹', continent: 'europe',
    ultimate: 'tesla-tether', ultimateName: 'Tesla Tether', ultimateDesc: 'Electrifies nearby cars: the further they get, the slower they move.',
    acquire: shop(500000, 1500, 18), model: 'character-male-d', colors: { paint: 0xffd21f, accent: 0x1a1426, glow: 0x7af0ff } },
  { id: 'luna', name: 'Luna', stat: 375, tier: 'S', carId: 'astro-comet', homeTrack: 'santorini', country: 'Greece', flag: '🇬🇷', continent: 'europe',
    ultimate: 'zero-g', ultimateName: 'Zero-G Bubble', ultimateDesc: 'Lifts nearby cars into zero gravity with no traction.',
    acquire: shop(500000, 1500, 19), model: 'character-female-f', colors: { paint: 0x3f7fff, accent: 0xffffff, glow: 0xc8b4ff } },
  { id: 'nyx', name: 'Nyx', stat: 375, tier: 'S', carId: 'viper-shadow', homeTrack: 'costa-brava', country: 'Spain', flag: '🇪🇸', continent: 'europe',
    ultimate: 'shadow-void', ultimateName: 'Shadow Void', ultimateDesc: 'Phases into a ghost dimension: invulnerable to walls and items.',
    acquire: shop(500000, 1500, 19), model: 'character-female-c', colors: { paint: 0x1a1426, accent: 0xb01f3a, glow: 0x9b5cff } },
  { id: 'sol', name: 'Sol', stat: 375, tier: 'S', carId: 'helios-hyper', homeTrack: 'pharaohs', country: 'Egypt', flag: '🇪🇬', continent: 'africa',
    ultimate: 'solar-flare', ultimateName: 'Solar Flare', ultimateDesc: 'A blinding solar flash whites out rival screens.',
    acquire: shop(500000, 1500, 19), model: 'character-male-e', colors: { paint: 0xffb01f, accent: 0x1f3a8a, glow: 0xffe14d } },
];

export const CARS: CarDef[] = [
  { id: 'chrono-phantom', name: 'Chrono Phantom', body: 'real_m3', paint: 0x8a8e93, feel: { accel: 1.05, handling: 1.05, weight: 1.0 } },
  { id: 'atom-runner', name: 'Atom Runner', body: 'kit_cage', feel: { accel: 1.06, handling: 1.08, weight: 0.85 } },
  { id: 'titan-breaker', name: 'Titan Breaker', body: 'kit_scrap', feel: { accel: 0.94, handling: 0.94, weight: 1.3 } },
  { id: 'sonic-pulse', name: 'Sonic Pulse GT', body: 'kit_toon', feel: { accel: 1.0, handling: 1.02, weight: 1.0 } },
  { id: 'atlas-nomad', name: 'Atlas Nomad', body: 'buggy_trophy', feel: { accel: 0.98, handling: 0.98, weight: 1.15 } },
  { id: 'juggernaut', name: 'Juggernaut R.S.', body: 'kit_bug', feel: { accel: 0.95, handling: 0.96, weight: 1.35 } },
  { id: 'bio-tracker', name: 'Bio-Tracker', body: 'kit_cage', feel: { accel: 1.04, handling: 1.06, weight: 0.9 } },
  { id: 'bounce-jumper', name: 'Bounce Jumper', body: 'buggy_open', feel: { accel: 1.05, handling: 1.04, weight: 0.85 } },
  { id: 'iron-marauder', name: 'Iron Marauder', body: 'kit_scrap', feel: { accel: 0.93, handling: 0.95, weight: 1.4 } },
  { id: 'toxic-hazard', name: 'Toxic Hazard', body: 'kit_bug', feel: { accel: 0.98, handling: 0.98, weight: 1.15 } },
  { id: 'dune-raider', name: 'Dune Raider', body: 'buggy', feel: { accel: 1.0, handling: 1.0, weight: 1.1 } },
  { id: 'acoustic-beast', name: 'Acoustic Beast', body: 'kit_toon', feel: { accel: 0.97, handling: 0.97, weight: 1.25 } },
  { id: 'ghost-stalker', name: 'Ghost Stalker', body: 'kit_blade', feel: { accel: 1.03, handling: 1.03, weight: 0.95 } },
  { id: 'tide-cutter', name: 'Tide Cutter', body: 'kit_cicada', feel: { accel: 1.02, handling: 1.04, weight: 0.95 } },
  { id: 'ronin-blade', name: 'Ronin Blade', body: 'buggy_rally', feel: { accel: 1.03, handling: 1.05, weight: 0.95 } },
  { id: 'skyline-sentinel', name: 'Skyline Sentinel', body: 'buggy_rally', feel: { accel: 1.02, handling: 1.05, weight: 0.95 } },
  { id: 'aero-jetstrider', name: 'Aero Jetstrider', body: 'kit_scifi', feel: { accel: 1.06, handling: 1.03, weight: 0.95 } },
  { id: 'cyber-spectre', name: 'Cyber Spectre', body: 'kit_blade', feel: { accel: 1.04, handling: 1.04, weight: 1.0 } },
  { id: 'volt-charger', name: 'Volt Charger', body: 'buggy', feel: { accel: 1.07, handling: 1.0, weight: 1.0 } },
  { id: 'astro-comet', name: 'Astro Comet', body: 'kit_cicada', feel: { accel: 1.05, handling: 1.07, weight: 0.85 } },
  { id: 'viper-shadow', name: 'Viper Shadow', body: 'buggy_rally', feel: { accel: 1.05, handling: 1.05, weight: 0.95 } },
  { id: 'helios-hyper', name: 'Helios Hyper', body: 'buggy', feel: { accel: 1.04, handling: 1.04, weight: 1.0 } },
];

export const driverById = (id: string): DriverDef => DRIVERS.find((d) => d.id === id)!;
export const carById = (id: string): CarDef => CARS.find((c) => c.id === id)!;
export const driversOf = (c: Continent): DriverDef[] => DRIVERS.filter((d) => d.continent === c);
