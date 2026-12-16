import { describe, expect, it } from 'vitest';
import { SPREAD, addBloom, recoverBloom, sampleCone, spreadDegrees } from './ballistics';

const still = { stance: 'standing' as const, speed: 0, ads: 0, bloom: 0 };

describe('spreadDegrees', () => {
  it('is tighter crouched or aimed, wider when moving', () => {
    const base = spreadDegrees(still);
    expect(spreadDegrees({ ...still, stance: 'crouching' })).toBeLessThan(base);
    expect(spreadDegrees({ ...still, ads: 1 })).toBeCloseTo(base * SPREAD.adsMul);
    expect(spreadDegrees({ ...still, speed: 3 })).toBeGreaterThan(base);
  });

  it('penalizes deliberate movement less, and focus tightens the cone', () => {
    const walk = { ...still, speed: 1.2 };
    const penalty = (i: Parameters<typeof spreadDegrees>[0]) => spreadDegrees(i) - spreadDegrees({ ...i, speed: 0 });
    expect(penalty({ ...walk, slow: true })).toBeCloseTo(penalty(walk) * SPREAD.slowMoveMul);
    expect(penalty({ ...walk, stance: 'crouching' })).toBeCloseTo(penalty(walk) * SPREAD.crouchMoveMul);
    expect(spreadDegrees({ ...still, focus: 1 })).toBeCloseTo(spreadDegrees(still) * SPREAD.focusMul);
  });

  it('never exceeds the max cone', () => {
    expect(spreadDegrees({ ...still, speed: 100, bloom: 100 })).toBe(SPREAD.maxDeg);
  });
});

describe('bloom', () => {
  it('caps while firing and recovers to zero, not below', () => {
    let b = 0;
    for (let i = 0; i < 50; i++) b = addBloom(b);
    expect(b).toBe(SPREAD.bloomMaxDeg);
    expect(recoverBloom(b, 10)).toBe(0);
  });
});

describe('sampleCone', () => {
  it('stays inside the cone at the extremes of the rng', () => {
    const limit = (2 * Math.PI) / 180;
    for (const rng of [() => 0, () => 0.999999, () => 0.5]) {
      const { yaw, pitch } = sampleCone(2, rng);
      expect(Math.hypot(yaw, pitch)).toBeLessThanOrEqual(limit + 1e-12);
    }
  });
});
