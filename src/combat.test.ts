import { describe, expect, it } from 'vitest';

// Imported inside each test so every test fails on its own until ./combat exists.
let C: typeof import('./combat');
async function load(): Promise<void> {
  C = await import('./combat');
}

type Senses = import('./combat').Senses;
type Brain = import('./combat').EnemyBrain;

const rng = () => 0;
const DT = 0.02;

/** Player in plain view: in front, line of sight, close, standing still. */
const seen = (): Senses => ({
  los: true,
  angleToPlayer: 0,
  distance: Math.min(3, C.AI.sightRange / 2),
  noise: 0,
  playerStance: 'standing',
  playerSpeed: 0,
});

/** Player behind a wall and silent. */
const hidden = (): Senses => ({ ...seen(), los: false, angleToPlayer: Math.PI });

/** Step the brain for `seconds` with fixed senses; returns how many ticks fired. */
function run(b: Brain, seconds: number, s: Senses): number {
  let fired = 0;
  const ticks = Math.max(0, Math.floor(seconds / DT));
  for (let i = 0; i < ticks; i++) if (b.update(DT, s, rng).fire) fired++;
  return fired;
}

/** An awake brain that has seen the player long enough to be shooting. */
function engagedBrain(): Brain {
  const b = new C.EnemyBrain();
  b.wake();
  const s = seen();
  expect(run(b, C.reactionDelay(s) + 3 * C.AI.fireIntervalSec + 0.5, s)).toBeGreaterThan(0);
  return b;
}

describe('EnemyBrain', () => {
  // AC-1
  it('goes alert on sight, turns, and holds fire until the reaction delay has passed', async () => {
    await load();
    const b = new C.EnemyBrain();
    expect(b.state).toBe('idle');
    b.wake();
    const s = seen();
    const first = b.update(DT, s, rng);
    expect(b.state).toBe('alert');
    expect(first.fire).toBe(false);
    expect(b.update(DT, s, rng).turnTo).toBe(true);
    const delay = C.reactionDelay(s);
    expect(run(b, delay * 0.8 - 2 * DT, s)).toBe(0);
    expect(run(b, delay * 0.2 + 3 * C.AI.fireIntervalSec + 0.5, s)).toBeGreaterThan(0);
    expect(b.state).toBe('engaging');
  });

  // AC-1
  it('never fires while asleep', async () => {
    await load();
    const b = new C.EnemyBrain();
    expect(b.asleep).toBe(true);
    const s = seen();
    expect(run(b, C.reactionDelay(s) + 10 * C.AI.fireIntervalSec + 2, s)).toBe(0);
  });

  // AC-1
  it('stops firing once dead', async () => {
    await load();
    const b = engagedBrain();
    expect(b.damage(C.DAMAGE.enemyHp)).toBe(true);
    expect(run(b, 10 * C.AI.fireIntervalSec + 2, seen())).toBe(0);
    expect(b.state).toBe('dead');
  });

  // AC-2
  it('drops back to alert when line of sight is lost while engaging', async () => {
    await load();
    const b = engagedBrain();
    expect(b.state).toBe('engaging');
    expect(b.update(DT, hidden(), rng).fire).toBe(false);
    expect(b.state).toBe('alert');
  });

  // AC-2
  it('dies when damage reaches its hp and reports the kill exactly once', async () => {
    await load();
    const b = new C.EnemyBrain();
    b.wake();
    expect(b.damage(C.DAMAGE.enemyHp - 1)).toBe(false);
    expect(b.state).not.toBe('dead');
    expect(b.damage(1)).toBe(true);
    expect(b.state).toBe('dead');
    expect(b.damage(C.DAMAGE.enemyHp)).toBe(false);

    const over = new C.EnemyBrain();
    over.wake();
    expect(over.damage(C.DAMAGE.enemyHp * 3)).toBe(true);
    expect(over.state).toBe('dead');
  });

  // AC-4
  it('ignores noise below the hearing threshold but alerts on noise above it', async () => {
    await load();
    const quiet = new C.EnemyBrain();
    quiet.wake();
    run(quiet, 1, { ...hidden(), noise: C.AI.hearThreshold * 0.9 });
    expect(quiet.state).toBe('idle');

    const loud = new C.EnemyBrain();
    loud.wake();
    run(loud, 1, { ...hidden(), noise: Math.min(1, C.AI.hearThreshold + 0.05) });
    expect(loud.state).toBe('alert');
  });
});

describe('canPerceive', () => {
  // AC-4
  it('hears without line of sight exactly from the threshold up', async () => {
    await load();
    const t = C.AI.hearThreshold;
    expect(C.canPerceive({ ...hidden(), noise: t - 0.001 }, 'idle')).toBe(false);
    expect(C.canPerceive({ ...hidden(), noise: t }, 'idle')).toBe(true);
  });
});

describe('reactionDelay', () => {
  // AC-3
  it('is slower against a crouched, slow-moving or distant player', async () => {
    await load();
    const base: Senses = { ...seen(), distance: 5, playerSpeed: 3.4 };
    const d = C.reactionDelay(base);
    expect(C.reactionDelay({ ...base, playerStance: 'crouching' })).toBeGreaterThan(d);
    expect(C.reactionDelay({ ...base, playerSpeed: 1.1 })).toBeGreaterThan(d);
    expect(C.reactionDelay({ ...base, distance: 20 })).toBeGreaterThan(d);
  });
});

describe('enemyHitChance', () => {
  // AC-3
  it('is lower against a crouched, moving or distant player', async () => {
    await load();
    const base: Senses = { ...seen(), distance: 2, playerSpeed: 0 };
    const p = C.enemyHitChance(base);
    expect(C.enemyHitChance({ ...base, playerStance: 'crouching' })).toBeLessThan(p);
    expect(C.enemyHitChance({ ...base, playerSpeed: 3.4 })).toBeLessThan(p);
    expect(C.enemyHitChance({ ...base, distance: 15 })).toBeLessThan(p);
  });

  // AC-3
  it('stays within [min, base] at every extreme', async () => {
    await load();
    const { min, base } = C.AI.hitChance;
    for (const playerStance of ['standing', 'crouching'] as const)
      for (const playerSpeed of [0, 1.1, 5.6, 50])
        for (const distance of [0, 1, 10, 100, 1000]) {
          const p = C.enemyHitChance({ ...seen(), playerStance, playerSpeed, distance });
          expect(p).toBeGreaterThanOrEqual(min);
          expect(p).toBeLessThanOrEqual(base);
        }
  });
});

describe('Health', () => {
  // AC-5
  it('reports true only on the hit that takes hp to zero or below', async () => {
    await load();
    const h = new C.Health(100);
    expect(h.hit(60)).toBe(false);
    expect(h.hp).toBe(40);
    expect(h.hit(40)).toBe(true); // exactly zero kills
    expect(h.hit(40)).toBe(false); // already dead
  });

  // AC-5
  it('with D2 values a player dies on the 3rd enemy hit and an enemy to 1 headshot or 2 body shots', async () => {
    await load();
    expect(C.DAMAGE).toEqual({ playerHp: 100, enemyHp: 100, enemyShot: 40, playerShot: 60, headshotMul: 2 });

    const player = new C.Health(C.DAMAGE.playerHp);
    expect([1, 2, 3].map(() => player.hit(C.DAMAGE.enemyShot))).toEqual([false, false, true]);

    const headshot = new C.Health(C.DAMAGE.enemyHp);
    expect(headshot.hit(C.DAMAGE.playerShot * C.DAMAGE.headshotMul)).toBe(true);

    const body = new C.Health(C.DAMAGE.enemyHp);
    expect([1, 2].map(() => body.hit(C.DAMAGE.playerShot))).toEqual([false, true]);
  });
});
