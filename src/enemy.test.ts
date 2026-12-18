import { describe, expect, it } from 'vitest';

// Imported per test so each test fails on its own while ./enemy does not exist yet.
const load = () => import('./enemy');

describe('tweenProgress', () => {
  // AC-4
  it('is elapsed/duration clamped to [0,1], and 1 for a non-positive duration', async () => {
    const { tweenProgress } = await load();
    expect(tweenProgress(0.1, 0.4)).toBeCloseTo(0.25);
    expect(tweenProgress(-0.2, 0.4)).toBe(0);
    expect(tweenProgress(1, 0.4)).toBe(1);
    expect(tweenProgress(0.3, 0)).toBe(1);
  });
});

describe('fallCurve', () => {
  // AC-4
  it('maps 0 to 0 and 1 to 1, clamps input, and never decreases', async () => {
    const { fallCurve } = await load();
    expect(fallCurve(0)).toBeCloseTo(0);
    expect(fallCurve(1)).toBeCloseTo(1);
    expect(fallCurve(-0.5)).toBeCloseTo(0);
    expect(fallCurve(1.5)).toBeCloseTo(1);
    let prev = fallCurve(0);
    for (let i = 1; i <= 100; i++) {
      const v = fallCurve(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      prev = v;
    }
  });
});

describe('poseBlend', () => {
  // AC-4
  it('interpolates linearly from -> to and clamps t to [0,1]', async () => {
    const { poseBlend } = await load();
    expect(poseBlend(-0.4, 1.2, 0.25)).toBeCloseTo(0);
    expect(poseBlend(-0.4, 1.2, 0)).toBeCloseTo(-0.4);
    expect(poseBlend(-0.4, 1.2, 1)).toBeCloseTo(1.2);
    expect(poseBlend(-0.4, 1.2, -1)).toBeCloseTo(-0.4);
    expect(poseBlend(-0.4, 1.2, 2)).toBeCloseTo(1.2);
  });
});

describe('POSE', () => {
  // AC-3
  it('finishes the death fall within 0.5 s', async () => {
    const { POSE, fallCurve, tweenProgress } = await load();
    expect(POSE.fallSec).toBeGreaterThan(0);
    expect(POSE.fallSec).toBeLessThanOrEqual(0.5);
    expect(fallCurve(tweenProgress(POSE.fallSec, POSE.fallSec))).toBeCloseTo(1);
  });
});
