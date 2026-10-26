// Master Spec §2 details for pods whose numbers the spec pins down.
import { describe, it, expect } from 'vitest';
import { Race } from '../src/game/race';
import { trackById } from '../src/data/tracks';
import { aiSetup } from '../src/game/setup';
import { noControls } from '../src/game/kart';
import { usePod } from '../src/game/pods';

function race() {
  const entrants = ['teko', 'rook', 'mila'].map((id, i) => ({ ...aiSetup(id, 250, 'dubai', 0.5), isPlayer: i === 0, skill: 1 }));
  const r = new Race({ track: trackById('dubai'), reverse: false, laps: 2, format: 'standard', pods: true, entrants });
  for (let t = 0; t < 6; t += 1 / 60) { r.update(1 / 60, { ...noControls(), throttle: 1 }); r.events = []; }
  return r;
}

describe('pod spec', () => {
  it('Phase Shift: 4 s ghost through cars, traps and walls', () => {
    const r = race();
    usePod(r, r.player, 'phase-shift');
    expect(r.player.has('ghost')).toBe(true);
    expect(r.player.has('wallghost')).toBe(true);
    expect(r.player.fx.get('ghost')!.t).toBeCloseTo(4);
  });
  it('Tick-Tock Bomb: sticks to the leader and blows after 5 s', () => {
    const r = race();
    const me = r.karts.find((k) => k.place === 3) ?? r.player;
    usePod(r, me, 'tick-tock-bomb');
    const bomb = r.entities.find((e) => e.kind === 'mine' && e.data.bomb);
    expect(bomb).toBeDefined();
    expect(bomb!.life).toBe(5);
  });
  it('Double Pod fills two slots', () => {
    const r = race();
    usePod(r, r.player, 'double-pod');
    expect(r.player.capacity).toBe(2);
    expect(r.player.slots).toHaveLength(2);
    expect(r.player.slots).not.toContain('double-pod');
  });
});
