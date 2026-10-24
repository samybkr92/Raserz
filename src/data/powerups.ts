// The 25 Power-Up Pods (GDD 1.1). Behaviour lives in src/game/pods.ts.

export type PodId =
  | 'plasma-nitro' | 'plasma-seeker' | 'gravity-well' | 'reflect-aegis' | 'pulse-mine' | 'kinetic-wave'
  | 'toxic-mist' | 'mag-tether' | 'overload-bolt' | 'steel-spikes' | 'frost-cannon' | 'piston-ram'
  | 'mud-splat' | 'glider-booster' | 'double-pod' | 'slime-slick' | 'hack-drone' | 'concrete-barrier'
  | 'siphon-beam' | 'parachute-trap' | 'spring-board' | 'web-launcher' | 'phase-shift' | 'tick-tock-bomb' | 'inferno-line';

export type PodKind = 'boost' | 'attack' | 'seeker' | 'hazard' | 'defense' | 'global' | 'utility';

export interface PodDef {
  id: PodId;
  name: string;
  kind: PodKind;
  icon: string;
  desc: string;
  /** Relative drop weight by race position: [leader, mid, back]. */
  weight: [number, number, number];
}

export const PODS: PodDef[] = [
  { id: 'plasma-nitro', name: 'Plasma Nitro', kind: 'boost', icon: '🔥', desc: 'Huge forward impulse with a damaging heat trail.', weight: [1, 3, 5] },
  { id: 'plasma-seeker', name: 'Plasma Seeker', kind: 'seeker', icon: '🚀', desc: 'Homing missile at the leader or nearest rival ahead.', weight: [0, 3, 5] },
  { id: 'gravity-well', name: 'Gravity Well', kind: 'hazard', icon: '🌀', desc: 'Gravity field pulls nearby cars in and drags their speed.', weight: [2, 2, 1] },
  { id: 'reflect-aegis', name: 'Reflect Aegis', kind: 'defense', icon: '🛡️', desc: 'Light shield that blocks damage and reflects homing shots.', weight: [5, 2, 1] },
  { id: 'pulse-mine', name: 'Pulse Mine', kind: 'hazard', icon: '💣', desc: 'Proximity mine; drains the victim’s boost.', weight: [4, 2, 1] },
  { id: 'kinetic-wave', name: 'Kinetic Wave', kind: 'attack', icon: '💥', desc: 'Radial shockwave knocks adjacent cars off course.', weight: [2, 3, 2] },
  { id: 'toxic-mist', name: 'Toxic Mist', kind: 'hazard', icon: '☁️', desc: 'Blinding smoke behind you that chips followers.', weight: [4, 2, 1] },
  { id: 'mag-tether', name: 'Mag-Tether', kind: 'boost', icon: '🧲', desc: 'Tractor beam latches onto the car ahead and pulls you.', weight: [0, 3, 4] },
  { id: 'overload-bolt', name: 'Overload Bolt', kind: 'global', icon: '⚡', desc: 'EMP hits the top 3: no power-ups for 4 s.', weight: [0, 2, 4] },
  { id: 'steel-spikes', name: 'Steel Spikes', kind: 'hazard', icon: '📍', desc: 'Tire-shredding strip ruins tailgaters’ grip.', weight: [4, 2, 1] },
  { id: 'frost-cannon', name: 'Frost Cannon', kind: 'attack', icon: '❄️', desc: 'Ice shot freezes rear tires into a slide.', weight: [1, 3, 3] },
  { id: 'piston-ram', name: 'Piston Ram', kind: 'attack', icon: '🔨', desc: 'Hydraulic rams shove side-by-side cars off the track.', weight: [2, 3, 2] },
  { id: 'mud-splat', name: 'Mud Splat', kind: 'attack', icon: '🟤', desc: 'Mud blob covers the target’s view.', weight: [1, 3, 3] },
  { id: 'glider-booster', name: 'Glider Booster', kind: 'boost', icon: '🪂', desc: 'Short wings lift you over hazards and tight turns.', weight: [1, 2, 4] },
  { id: 'double-pod', name: 'Double Pod', kind: 'utility', icon: '🎁', desc: 'Fills both item slots at once.', weight: [1, 2, 2] },
  { id: 'slime-slick', name: 'Slime Slick', kind: 'hazard', icon: '🟢', desc: 'Gooey puddle spins crossing cars 360°.', weight: [4, 2, 1] },
  { id: 'hack-drone', name: 'Hack Drone', kind: 'seeker', icon: '🛸', desc: 'Seeks 1st place and erases their stored power-ups.', weight: [0, 2, 3] },
  { id: 'concrete-barrier', name: 'Concrete Barrier', kind: 'hazard', icon: '🧱', desc: 'Spawns a temporary stone block on the track.', weight: [3, 2, 1] },
  { id: 'siphon-beam', name: 'Siphon Beam', kind: 'attack', icon: '🔋', desc: 'Steals 25% Ultimate charge from the car ahead.', weight: [1, 2, 3] },
  { id: 'parachute-trap', name: 'Parachute Trap', kind: 'seeker', icon: '🎈', desc: 'Drag chute on the leader slashes top speed.', weight: [0, 2, 4] },
  { id: 'spring-board', name: 'Spring Board', kind: 'hazard', icon: '🪀', desc: 'Spring trap launches crossing cars high.', weight: [3, 2, 1] },
  { id: 'web-launcher', name: 'Web Launcher', kind: 'attack', icon: '🕸️', desc: 'Webs the target’s wheels: no Nitro, no drifting.', weight: [1, 3, 3] },
  { id: 'phase-shift', name: 'Phase Shift', kind: 'defense', icon: '👻', desc: 'Ghost form for 4 s: pass through cars and traps.', weight: [3, 2, 2] },
  { id: 'tick-tock-bomb', name: 'Tick-Tock Bomb', kind: 'seeker', icon: '⏰', desc: 'Sticky timer bomb on the leader; bump to pass it on.', weight: [0, 2, 3] },
  { id: 'inferno-line', name: 'Inferno Line', kind: 'hazard', icon: '🔥', desc: 'Ignited trail scorches everyone following.', weight: [3, 2, 1] },
];

export const podById = (id: PodId): PodDef => PODS.find((p) => p.id === id)!;
