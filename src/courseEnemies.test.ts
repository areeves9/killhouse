import { describe, expect, it } from 'vitest';
import { PENALTY, scoreRun } from './run';

// Imported per test so each test fails on its own while the helpers do not exist yet.
const load = () => import('./level');

describe('applyEnemyHit', () => {
  // AC-3
  it('takes 60 hp per body hit, so a full-health enemy needs two, and dies at exactly 0', async () => {
    const { applyEnemyHit } = await load();
    expect(applyEnemyHit(100, false)).toEqual({ hp: 40, dead: false });
    expect(applyEnemyHit(60, false)).toEqual({ hp: 0, dead: true });
  });

  // AC-3
  it('doubles damage for a head hit (120), killing a full-health enemy in one and clamping hp at 0', async () => {
    const { applyEnemyHit } = await load();
    expect(applyEnemyHit(100, true)).toEqual({ hp: 0, dead: true });
    expect(applyEnemyHit(150, true)).toEqual({ hp: 30, dead: false });
  });
});

describe('enemyTally', () => {
  // AC-4
  it('counts every enemy as a hostile and only dead ones as down, so live ones score as missed', async () => {
    const { enemyTally } = await load();
    const tally = enemyTally([{ dead: true }, { dead: false }, { dead: true }]);
    expect(tally).toEqual({ hostiles: 3, hostilesDown: 2 });
    const s = scoreRun({ time: 10, friendliesHit: 0, shots: 0, shotsOnTarget: 0, ...tally });
    expect(s.penalty).toBeCloseTo(PENALTY.missedHostile);
  });
});
