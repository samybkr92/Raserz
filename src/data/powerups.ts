// 25 custom power-up pods across 4 functional categories (no emojis, no yellow colors).

export type PodId =
  | 'plasma-nitro'
  | 'glider-booster'
  | 'piston-ram'
  | 'spring-board'
  | 'double-pod'
  | 'siphon-beam'
  | 'plasma-seeker'
  | 'kinetic-wave'
  | 'overload-bolt'
  | 'frost-cannon'
  | 'mag-tether'
  | 'hack-drone'
  | 'web-launcher'
  | 'tick-tock-bomb'
  | 'pulse-mine'
  | 'toxic-mist'
  | 'steel-spikes'
  | 'mud-splat'
  | 'slime-slick'
  | 'concrete-barrier'
  | 'parachute-trap'
  | 'inferno-line'
  | 'gravity-well'
  | 'reflect-aegis'
  | 'phase-shift';

export type PodKind = 'boost' | 'projectile' | 'hazard' | 'shield';

export interface PodDef {
  id: PodId;
  name: string;
  kind: PodKind;
  icon: PodId;
  color: number;
  charges: number;
  desc: string;
  /** Drop weight by position band: [leader, mid-pack, back-pack]. */
  weight: [number, number, number];
}

export const PODS: PodDef[] = [
  // Boosts
  { id: 'plasma-nitro', name: 'Plasma Nitro', kind: 'boost', icon: 'plasma-nitro', color: 0x06b6d4, charges: 1, desc: 'Instant surge of hyper-velocity thrust.', weight: [6, 14, 18] },
  { id: 'glider-booster', name: 'Aero Thruster', kind: 'boost', icon: 'glider-booster', color: 0x38bdf8, charges: 1, desc: 'Sustained aerodynamic slipstream boost.', weight: [2, 8, 14] },
  { id: 'piston-ram', name: 'Kinetic Ram', kind: 'boost', icon: 'piston-ram', color: 0xf97316, charges: 1, desc: 'Heavy forward dash that shunts rivals aside.', weight: [4, 10, 8] },
  { id: 'spring-board', name: 'Hydraulic Leap', kind: 'boost', icon: 'spring-board', color: 0x22d3ee, charges: 1, desc: 'Vaults over hazards with a forward burst.', weight: [8, 8, 5] },
  { id: 'double-pod', name: 'Twin Core', kind: 'boost', icon: 'double-pod', color: 0xec4899, charges: 2, desc: 'Expands pod capacity and loads two modules.', weight: [4, 9, 12] },
  { id: 'siphon-beam', name: 'Energy Siphon', kind: 'boost', icon: 'siphon-beam', color: 0x10b981, charges: 1, desc: 'Drains momentum from the nearest ahead rival.', weight: [2, 10, 12] },

  // Projectiles
  { id: 'plasma-seeker', name: 'Seeker Torpedo', kind: 'projectile', icon: 'plasma-seeker', color: 0xf43f5e, charges: 1, desc: 'Locks onto the racer ahead and detonates.', weight: [3, 12, 16] },
  { id: 'kinetic-wave', name: 'Shockwave Pulse', kind: 'projectile', icon: 'kinetic-wave', color: 0x38bdf8, charges: 1, desc: 'Emits a radial kinetic blast that spins nearby cars.', weight: [6, 10, 8] },
  { id: 'overload-bolt', name: 'Arc Cannon', kind: 'projectile', icon: 'overload-bolt', color: 0x0ea5e9, charges: 1, desc: 'High-voltage EMP that locks top-3 rival power-ups.', weight: [0, 5, 12] },
  { id: 'frost-cannon', name: 'Cryo Lance', kind: 'projectile', icon: 'frost-cannon', color: 0x67e8f9, charges: 2, desc: 'Freezes target tires and reduces grip.', weight: [4, 10, 10] },
  { id: 'mag-tether', name: 'Mag Grapple', kind: 'projectile', icon: 'mag-tether', color: 0xe11d48, charges: 1, desc: 'Magnetic tether that pulls you toward the pack.', weight: [0, 8, 14] },
  { id: 'hack-drone', name: 'EMP Drone', kind: 'projectile', icon: 'hack-drone', color: 0x8b5cf6, charges: 1, desc: 'Autonomous drone that scrambles the leader.', weight: [0, 6, 11] },
  { id: 'web-launcher', name: 'Stasis Net', kind: 'projectile', icon: 'web-launcher', color: 0x94a3b8, charges: 2, desc: 'Fires a carbon-fiber net that disables drift and nitro.', weight: [3, 9, 8] },
  { id: 'tick-tock-bomb', name: 'Proximity Core', kind: 'projectile', icon: 'tick-tock-bomb', color: 0xf97316, charges: 1, desc: 'Attaches a timed charge to the leader; bump to pass!', weight: [0, 6, 10] },

  // Hazards
  { id: 'pulse-mine', name: 'EMP Mine', kind: 'hazard', icon: 'pulse-mine', color: 0xf43f5e, charges: 2, desc: 'Drops an armed proximity mine on the racing line.', weight: [14, 10, 4] },
  { id: 'toxic-mist', name: 'Ion Cloud', kind: 'hazard', icon: 'toxic-mist', color: 0x10b981, charges: 1, desc: 'Deploys a dense ion fog bank behind your tail.', weight: [12, 8, 3] },
  { id: 'steel-spikes', name: 'Carbon Caltrops', kind: 'hazard', icon: 'steel-spikes', color: 0x64748b, charges: 2, desc: 'Shreds traction of anyone following your line.', weight: [12, 9, 3] },
  { id: 'mud-splat', name: 'Oil Slick', kind: 'hazard', icon: 'mud-splat', color: 0x6366f1, charges: 2, desc: 'Fires a synthetic slick that obscures rival visors.', weight: [8, 10, 6] },
  { id: 'slime-slick', name: 'Cryo Slick', kind: 'hazard', icon: 'slime-slick', color: 0x14b8a6, charges: 2, desc: 'Freezes a patch of tarmac behind your diffuser.', weight: [13, 9, 3] },
  { id: 'concrete-barrier', name: 'Laser Pylon', kind: 'hazard', icon: 'concrete-barrier', color: 0xe11d48, charges: 1, desc: 'Deploys a portable energy chicane behind you.', weight: [10, 6, 2] },
  { id: 'parachute-trap', name: 'Drag Chute', kind: 'hazard', icon: 'parachute-trap', color: 0xec4899, charges: 1, desc: 'Attaches a high-drag drogue chute to the leader.', weight: [0, 7, 11] },
  { id: 'inferno-line', name: 'Plasma Trail', kind: 'hazard', icon: 'inferno-line', color: 0xf97316, charges: 1, desc: 'Leaves a scorching plasma wake behind your car.', weight: [10, 8, 4] },
  { id: 'gravity-well', name: 'Singularity Well', kind: 'hazard', icon: 'gravity-well', color: 0xa855f7, charges: 1, desc: 'Warps local gravity, pulling rivals off the apex.', weight: [5, 8, 6] },

  // Shields
  { id: 'reflect-aegis', name: 'Aegis Matrix', kind: 'shield', icon: 'reflect-aegis', color: 0x38bdf8, charges: 1, desc: 'Deflects incoming impacts and projectiles.', weight: [12, 10, 6] },
  { id: 'phase-shift', name: 'Phase Cloak', kind: 'shield', icon: 'phase-shift', color: 0xc084fc, charges: 1, desc: 'Phases chassis through traffic, walls, and hazards.', weight: [6, 9, 12] },
];

export const POD_BY_ID: Record<PodId, PodDef> = Object.fromEntries(PODS.map((p) => [p.id, p])) as Record<PodId, PodDef>;

export const podById = (id: PodId): PodDef => POD_BY_ID[id] ?? PODS[0];
