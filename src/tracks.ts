// Track definitions. Each map is a closed loop of control points (x, z in meters) plus a palette.

export interface TrackPalette {
  skyTop: number;
  skyHorizon: number;
  fog: number;
  sun: number;
  ground: number;
  shoulder: number;
  road: number;
  roadLine: number;
  curbA: number;
  curbB: number;
  wallA: number;
  wallB: number;
  water: number;
  sand: number;
  foliage: number[];
  trunk: number;
  rock: number;
}

export interface TrackDef {
  id: string;
  name: string;
  subtitle: string;
  points: [number, number][];
  /** Half width of the asphalt. */
  roadHalfWidth: number;
  /** Boost pads: fraction of lap (0..1) and lateral offset in meters (+ = right). */
  boostPads: { at: number; lateral: number }[];
  /** Rows of item boxes across the road, at fraction of lap. */
  itemRows: number[];
  scenery: 'palms' | 'cactus';
  palette: TrackPalette;
}

export const TRACKS: TrackDef[] = [
  {
    id: 'coral-coast',
    name: 'Coral Coast',
    subtitle: 'Sunny island loop with a twisty cove',
    roadHalfWidth: 9,
    points: [
      [0, 0], [70, -4], [130, 10], [168, 52], [160, 104], [124, 132], [88, 120],
      [70, 92], [44, 76], [16, 98], [22, 140], [-8, 176], [-62, 178], [-104, 146],
      [-112, 96], [-150, 66], [-160, 18], [-128, -16], [-70, -12],
    ],
    boostPads: [{ at: 0.06, lateral: -3 }, { at: 0.36, lateral: 3 }, { at: 0.71, lateral: 0 }],
    itemRows: [0.15, 0.48, 0.83],
    scenery: 'palms',
    palette: {
      skyTop: 0x3a8dff, skyHorizon: 0xbfe8ff, fog: 0xbfe8ff, sun: 0xfff2d1,
      ground: 0x6ccf5a, shoulder: 0xf3d99b, road: 0x55607a, roadLine: 0xffffff,
      curbA: 0xff4f5e, curbB: 0xffffff, wallA: 0xff4f8b, wallB: 0xffffff,
      water: 0x2fc6e8, sand: 0xf6e0a6, foliage: [0x3fbf4f, 0x58d16b, 0x2ea84a], trunk: 0x9a6a3c, rock: 0x9aa3b5,
    },
  },
  {
    id: 'neon-canyon',
    name: 'Neon Canyon',
    subtitle: 'Sunset desert with long drifts',
    roadHalfWidth: 9.5,
    points: [
      [0, 0], [90, 0], [150, 30], [170, 90], [130, 140], [70, 138], [30, 108],
      [-14, 108], [-40, 160], [-110, 170], [-160, 120], [-150, 50], [-90, 30], [-60, -10],
    ],
    boostPads: [{ at: 0.1, lateral: 0 }, { at: 0.42, lateral: -3.5 }, { at: 0.78, lateral: 3.5 }],
    itemRows: [0.2, 0.55, 0.88],
    scenery: 'cactus',
    palette: {
      skyTop: 0x2b1a5e, skyHorizon: 0xff9a5c, fog: 0xf0906a, sun: 0xffc48a,
      ground: 0xe3995b, shoulder: 0xf1c27d, road: 0x4a3f62, roadLine: 0xffe066,
      curbA: 0x2fe0ff, curbB: 0x2b1a5e, wallA: 0xff3fa4, wallB: 0x2fe0ff,
      water: 0x7a4fd1, sand: 0xd9844a, foliage: [0x3fa36b, 0x4fbf7a, 0x2f8a5b], trunk: 0x6b4a2f, rock: 0xb4644a,
    },
  },
];
