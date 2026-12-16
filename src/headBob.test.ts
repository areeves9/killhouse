import { describe, expect, it } from 'vitest';
import { GAIT, advancePhase, bobOffset } from './headBob';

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
});
