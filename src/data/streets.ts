// How each place dresses its streets: pavement, kerb and the street trees people actually plant there.
// Tree crowns follow the forms used for street trees: clipped box and ball (ficus in North African and Middle Eastern
// boulevards), pleached curtains (Parisian planes), vase and round broadleaves (London/New York planes, zelkova,
// linden), columnar cypress and umbrella pine (Mediterranean), cones (ginkgo, conifers), and palms by type.
// Places with no street trees (deserts, the steppe, Santorini's lanes, the motorway) get none.

export type Paving = 'slab-dark' | 'slab-light' | 'stone' | 'brick' | 'marble' | 'wave' | 'setts' | 'granite';
export type Species =
  | 'ficus-box' | 'ficus-ball' | 'plane-pleached' | 'broadleaf' | 'small-broadleaf'
  | 'cypress' | 'umbrella-pine' | 'cone' | 'conifer'
  | 'date-palm' | 'fan-palm' | 'coconut';

export interface StreetStyle {
  paving: Paving;
  /** Kerb stone colour. */
  kerb: number;
  /** Pedestrian railing colour along the outer edge. */
  rail: number;
  /** Street trees, picked in turn along the route; empty = none. */
  trees: Species[];
  /** Metres between trees along each side. */
  spacing: number;
}

const S = (paving: Paving, trees: Species[], spacing = 16, kerb = 0x8e9196, rail = 0x23262b): StreetStyle => ({ paving, kerb, rail, trees, spacing });

export const STREETS: Record<string, StreetStyle> = {
  algiers: S('stone', ['ficus-box', 'ficus-box', 'fan-palm'], 15, 0xd9d4ca, 0x1d2a24),
  bejaia: S('stone', ['ficus-ball', 'ficus-box'], 15, 0xd9d4ca, 0x1d2a24),
  marrakech: S('stone', ['date-palm', 'ficus-box'], 15, 0xc9b49a, 0x2a2420),
  pharaohs: S('stone', ['date-palm'], 22, 0xcfc2a6),
  riyadh: S('marble', ['date-palm'], 18, 0xe2ddd3, 0x2a2b2e),
  dubai: S('marble', ['date-palm', 'fan-palm'], 18, 0xe8e4dc, 0x2a2b2e),
  tokyo: S('slab-dark', ['cone', 'broadleaf'], 14),
  seoul: S('slab-dark', ['cone'], 14),
  shanghai: S('granite', ['broadleaf'], 15),
  singapore: S('slab-light', ['broadleaf', 'coconut'], 16),
  mumbai: S('slab-light', ['coconut'], 18),
  london: S('slab-light', ['broadleaf'], 17),
  'new-york': S('slab-light', ['broadleaf', 'small-broadleaf'], 15),
  riviera: S('granite', ['plane-pleached'], 9, 0x9a9c9e),
  colosseum: S('setts', ['umbrella-pine', 'cypress'], 20, 0xa8a59e),
  'costa-brava': S('stone', ['umbrella-pine', 'fan-palm'], 18),
  monaco: S('brick', ['fan-palm', 'umbrella-pine'], 16, 0xd4cfc6),
  istanbul: S('stone', ['broadleaf', 'cypress'], 18),
  rio: S('wave', ['coconut', 'broadleaf'], 15, 0xe8e6e0),
  'buenos-aires': S('slab-light', ['broadleaf'], 15),
  fiesta: S('stone', ['ficus-ball', 'broadleaf'], 16, 0xd8cdb8),
  cape: S('slab-light', ['umbrella-pine'], 22),
  bergen: S('setts', ['small-broadleaf'], 18),
  queenstown: S('slab-dark', ['conifer'], 20),
  rocky: S('slab-dark', ['conifer'], 18),
  jungle: S('slab-light', [], 20),
  santorini: S('marble', [], 20, 0xf2f0ea),
  outback: S('slab-light', [], 20),
  steppe: S('slab-dark', [], 20),
  simien: S('stone', [], 20),
  // Munich: granite slabs and setts, limes and chestnuts on the boulevards.
  autobahn: S('granite', ['broadleaf', 'small-broadleaf'], 16, 0x9a9c9e),
};

export const streetStyle = (id: string): StreetStyle => STREETS[id] ?? S('slab-dark', ['broadleaf'], 16);
