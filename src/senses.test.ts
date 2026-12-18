import { describe, expect, it } from 'vitest';
import { AI } from './combat';

// Imported per test so each test fails on its own while ./senses does not exist yet.
const load = () => import('./senses');

// Player footstep loudness per gait, mirrored from STEP_LOUDNESS in src/player.ts (not exported).
const STEP = { sprint: 1, walk: 0.6, crouch: 0.3, slow: 0.22 };

type P = { x: number; z: number };

/** Asserts that yaw faces from `from` toward `to`: facing direction is (sin yaw, cos yaw). */
function expectFacing(yaw: number, from: P, to: P): void {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  expect(Math.sin(yaw)).toBeCloseTo(dx / d, 6);
  expect(Math.cos(yaw)).toBeCloseTo(dz / d, 6);
}

describe('yawTo', () => {
  // AC-5
  it('returns the rotation.y that faces from the first point toward the second', async () => {
    const { yawTo } = await load();
    expect(yawTo({ x: 0, z: 0 }, { x: 0, z: 5 })).toBeCloseTo(0);
    expect(yawTo({ x: 0, z: 0 }, { x: 4, z: 0 })).toBeCloseTo(Math.PI / 2);
    const from = { x: 2, z: 3 };
    const to = { x: -1, z: -4 };
    expectFacing(yawTo(from, to), from, to);
  });
});

describe('angleToPlayer', () => {
  // AC-5
  it('is 0 straight ahead, positive toward +x and negative toward -x at yaw 0, and PI directly behind', async () => {
    const { angleToPlayer } = await load();
    const e = { x: 1, z: 1 };
    expect(angleToPlayer(e, 0, { x: 1, z: 9 })).toBeCloseTo(0);
    expect(angleToPlayer(e, Math.PI / 2, { x: 9, z: 1 })).toBeCloseTo(0);
    expect(angleToPlayer(e, 0, { x: 2, z: 2 })).toBeCloseTo(Math.PI / 4);
    expect(angleToPlayer(e, 0, { x: 0, z: 2 })).toBeCloseTo(-Math.PI / 4);
    expect(angleToPlayer(e, 0, { x: 1, z: -5 })).toBeCloseTo(Math.PI);
  });

  // AC-5
  it('wraps any enemy yaw into (-PI, PI] so that enemyYaw + result faces the player', async () => {
    const { angleToPlayer, yawTo } = await load();
    const e = { x: 2, z: 3 };
    const players: P[] = [
      { x: 5, z: -1 },
      { x: -4, z: 6 },
      { x: 2.5, z: 10 },
    ];
    for (const yaw of [3 * Math.PI, -5 * Math.PI / 2, -0.1, 7, 13.3]) {
      for (const p of players) {
        const a = angleToPlayer(e, yaw, p);
        expect(a).toBeGreaterThan(-Math.PI);
        expect(a).toBeLessThanOrEqual(Math.PI);
        expectFacing(yaw + a, e, p);
        expect(angleToPlayer(e, yawTo(e, p), p)).toBeCloseTo(0, 6);
      }
    }
  });
});

describe('noiseAt', () => {
  // AC-5
  it('is min(loudness, 1) at the source, never rises with distance, stays in 0..1, and is 0 at or past the radius', async () => {
    const { noiseAt } = await load();
    const radius = 10;
    expect(noiseAt(0.6, 0, radius)).toBeCloseTo(0.6);
    expect(noiseAt(1.5, 0, radius)).toBeCloseTo(1);
    expect(noiseAt(0.6, radius, radius)).toBe(0);
    expect(noiseAt(0.6, radius * 3, radius)).toBe(0);
    for (const loudness of [0.6, 1.5]) {
      let prev = Infinity;
      for (let d = 0; d <= radius * 1.5; d += 0.25) {
        const n = noiseAt(loudness, d, radius);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(prev);
        prev = n;
      }
    }
  });
});

describe('hearing rules', () => {
  // AC-5
  it('never lets crouched or slow footsteps reach the hear threshold, while a sprint step at 3 m does and fades by stepRadius', async () => {
    const { noiseAt, HEARING } = await load();
    for (const loudness of [STEP.crouch, STEP.slow]) {
      for (let d = 0; d <= HEARING.stepRadius * 2; d += 0.25) {
        expect(noiseAt(loudness, d, HEARING.stepRadius)).toBeLessThan(AI.hearThreshold);
      }
    }
    expect(noiseAt(STEP.sprint, 3, HEARING.stepRadius)).toBeGreaterThanOrEqual(AI.hearThreshold);
    expect(noiseAt(STEP.sprint, HEARING.stepRadius, HEARING.stepRadius)).toBeLessThan(AI.hearThreshold);
  });

  // AC-5
  it('lets a player gunshot reach the hear threshold at 15 m', async () => {
    const { noiseAt, HEARING } = await load();
    expect(noiseAt(HEARING.shotLoudness, 15, HEARING.shotRadius)).toBeGreaterThanOrEqual(AI.hearThreshold);
  });
});
