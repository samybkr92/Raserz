// Point-to-point stages: a real route from a start to a separate finish, run once.
import { describe, it, expect } from 'vitest';
import { Race } from '../src/game/race';
import { Track } from '../src/game/track';
import { trackById } from '../src/data/tracks';
import { REAL_TRACKS } from '../src/data/realTracks';
import { aiSetup } from '../src/game/setup';
import { AIDriver } from '../src/game/ai';

const DT = 1 / 60;

/** A winding 4 km coast road with a hairpin, as a baked stage would look. */
function stage(id: string) {
  const path: number[] = [], elev: number[] = [], half: number[] = [], surface: ('asphalt')[] = [];
  for (let s = 0; s <= 4000; s += 20) {
    const x = s < 2600 ? s : 2600 + Math.sin((s - 2600) / 260) * 260;
    const z = s < 2600 ? Math.sin(s / 300) * 160 : 160 + (1 - Math.cos((s - 2600) / 260)) * 260;
    path.push(+x.toFixed(1), +z.toFixed(1));
    elev.push(Math.sin(s / 700) * 12);
    half.push(9);
    surface.push('asphalt');
  }
  REAL_TRACKS[id] = { center: [0, 0], path, elev, half, surface, sectors: [{ at: 0, name: 'Harbour' }, { at: 0.5, name: 'Cliffs' }], open: true };
  return { ...trackById('riyadh'), id };
}

describe('point-to-point stage', () => {
  it('builds an open route with a start line and a finish line', () => {
    const t = new Track(stage('test-stage-a'));
    expect(t.closed).toBe(false);
    expect(t.n).toBeGreaterThan(1500);
    expect(t.length).toBeGreaterThan(3500);
    expect(t.startS).toBeGreaterThan(50);
    expect(t.finishS).toBeLessThan(t.length - 100);
    expect(t.deltaS(100, t.length - 100)).toBeCloseTo(t.length - 200, 0);
    expect(t.wrapS(t.length + 50)).toBe(t.length);
    expect(t.wrapS(-20)).toBe(0);
    // The two ends are far apart: nothing joins them.
    expect(t.points[0].distanceTo(t.points[t.n - 1])).toBeGreaterThan(1000);
  });

  it('runs once from the grid to the finish and stops everyone in the run-off', () => {
    const def = stage('test-stage-b');
    const entrants = ['teko', 'rook', 'sol', 'luna'].map((id, i) => ({ ...aiSetup(id, 500, 0.5), isPlayer: i === 0, skill: 1 }));
    const r = new Race({ track: def, reverse: false, laps: 3, format: 'standard', entrants, pods: true });
    expect(r.laps).toBe(1);
    // The grid sits behind the start line, inside the route.
    for (const k of r.karts) { expect(k.raceDist).toBeLessThan(0); expect(k.hit.s).toBeGreaterThan(0); }
    const pilot = new AIDriver(r.player, r, 5);
    let t = 0;
    for (; t < 400 && !r.done; t += DT) {
      r.update(DT, r.phase === 'countdown' ? { throttle: 1, steer: 0, drift: false, nitro: false, item: false, ult: false } : pilot.think(DT));
      r.events = [];
      for (const k of r.karts) expect(Number.isFinite(k.pos.x + k.pos.z)).toBe(true);
    }
    expect(r.done).toBe(true);
    expect(r.player.finished).toBe(true);
    expect(r.player.raceDist).toBeGreaterThanOrEqual(r.track.lapLength - 1);
    // About a minute and a half for 3.7 km of race distance.
    expect(t).toBeGreaterThan(40);
    const res = r.outcome!;
    expect(res.entries).toHaveLength(4);
    expect(res.playerPlace).toBeGreaterThanOrEqual(1);
    // Finished cars brake in the run-off instead of running off the end of the road.
    for (let i = 0; i < 600; i++) { r.update(DT, { throttle: 1, steer: 0, drift: false, nitro: false, item: false, ult: false }); r.events = []; }
    for (const k of r.karts.filter((k) => k.finished)) expect(k.hit.s).toBeLessThan(r.track.length - 1);
  });

  it('the real stages run through their sights in order, at a 10 min (250 HP) length', () => {
    const want: Record<string, string[]> = {
      algiers: ['Bouzaréah', "Notre-Dame d'Afrique", 'Bab El Oued', 'Kasbah', 'Front de Mer', 'Telemly', 'Maqam Echahid', "Jardin d'Essai", 'Les Sablettes', 'Djamaa El Djazair'],
      bejaia: ['Yemma Gouraya', 'Route de Boulimat', 'Tala Merkha', 'Ighil Ouazzoug', 'Iryahen', 'Sidi Ali Lebhar', 'Port of Bejaia', 'Rue de la Liberté', 'Boulevard Amirouche', 'Place du 1er Novembre', 'Brise de Mer'],
      rio: ['São Conrado', 'Avenida Niemeyer', 'Leblon', 'Lagoa', 'Ipanema', 'Arpoador', 'Copacabana', 'Leme', 'Botafogo', 'Pão de Açúcar'],
      autobahn: ['Fröttmaning Arena', 'Schwabing', 'Siegestor', 'Odeonsplatz', 'Isartor', 'Maximilianstraße', 'Friedensengel', 'Deutsches Museum', 'Stachus', 'Königsplatz', 'Olympiapark'],
    };
    for (const [id, sights] of Object.entries(want)) {
      const t = new Track(trackById(id));
      expect(t.closed, id).toBe(false);
      // ~10 min at a 250 HP car's ~145 km/h average, ~6 min for a hypercar.
      expect(t.lapLength, id).toBeGreaterThan(22000);
      expect(t.lapLength, id).toBeLessThan(26000);
      const names = t.sectors.map((x) => x.name);
      const order = sights.map((n) => names.indexOf(n));
      expect(order.every((i) => i >= 0), `${id} sights ${names.join(', ')}`).toBe(true);
      expect([...order].sort((a, b) => a - b), id).toEqual(order);
    }
  });

  it('ultimates come back every 3 km of a stage, Samy\'s Time Stop every 6 km', () => {
    const t = new Track(trackById('algiers'));
    expect(t.legOf(100)).toBe(1);
    expect(t.legOf(3100)).toBe(2);
    expect(t.legOf(3100, 6000)).toBe(1);
    expect(t.legOf(6100, 6000)).toBe(2);
  });
});

