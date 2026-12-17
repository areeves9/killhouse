import { describe, expect, it } from 'vitest';
import { GAIT, advancePhase, bobOffset, footfallsBetween, stepSpring } from './headBob';

describe('head bob', () => {
  it('advances one footfall (π) per stride walked', () => {
    expect(advancePhase(0, GAIT.walk.stride, GAIT.walk.stride)).toBeCloseTo(Math.PI);
  });

  it('dips lowest at footfalls and sways to alternate sides each step', () => {
    const g = GAIT.walk;
    const footfall = bobOffset(Math.PI, g).y;
    for (let p = 0; p < 2 * Math.PI; p += 0.1) expect(bobOffset(p, g).y).toBeGreaterThanOrEqual(footfall - 1e-12);
    const firstStep = bobOffset(Math.PI / 2, g).x;
    const secondStep = bobOffset((3 * Math.PI) / 2, g).x;
    expect(Math.sign(firstStep)).toBe(-Math.sign(secondStep));
  });

  it('counts each footfall once, however the frames split the step', () => {
    expect(footfallsBetween(Math.PI - 0.01, Math.PI + 0.01)).toBe(1);
    expect(footfallsBetween(Math.PI + 0.01, Math.PI + 0.5)).toBe(0);
    expect(footfallsBetween(0.1, 2 * Math.PI + 0.1)).toBe(2);
  });

  it('weight dip springs back to rest after an impulse without ringing', () => {
    const s = { x: 0, v: 0.5 };
    let peak = 0;
    let undershoot = 0;
    for (let i = 0; i < 90; i++) {
      stepSpring(s, 1 / 60, 140, 18);
      peak = Math.max(peak, s.x);
      undershoot = Math.min(undershoot, s.x);
    }
    expect(peak).toBeGreaterThan(0.01);
    expect(Math.abs(s.x)).toBeLessThan(0.001);
    expect(-undershoot).toBeLessThan(peak * 0.2);
  });
});
