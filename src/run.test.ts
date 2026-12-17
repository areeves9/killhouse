import { describe, expect, it } from 'vitest';
import { PENALTY, RunTracker, loadBest, saveIfBest, scoreRun, type Course } from './run';

const course: Course = {
  start: { x0: -1, z0: -1, x1: 1, z1: 1 },
  exit: { x0: 9, z0: -1, x1: 11, z1: 1 },
  zones: [{ id: 'a', area: { x0: 4, z0: -1, x1: 6, z1: 1 } }],
};

describe('RunTracker', () => {
  it('arms on the pad and only starts the clock once the player leaves it', () => {
    const r = new RunTracker(course);
    expect(r.update(0.1, 0, 0)).toEqual([{ type: 'ready' }]);
    r.update(5, 0, 0);
    expect(r.time).toBe(0);
    expect(r.update(0.1, 2, 0)).toEqual([{ type: 'start' }]);
    r.update(0.5, 3, 0);
    expect(r.time).toBeCloseTo(0.5);
  });

  it('pops each zone once and stops the clock at the exit', () => {
    const r = new RunTracker(course);
    r.update(0, 0, 0);
    r.update(0, 2, 0);
    expect(r.update(1, 5, 0)).toEqual([{ type: 'zone', id: 'a' }]);
    expect(r.update(1, 5, 0)).toEqual([]);
    expect(r.update(1, 10, 0)).toEqual([{ type: 'finish', time: 3 }]);
    r.update(1, 10, 0);
    expect(r.time).toBe(3);
    expect(r.update(0, 0, 0)).toEqual([{ type: 'ready' }]); // back on the pad re-arms
  });
});

describe('scoring', () => {
  it('adds a penalty per missed hostile, friendly hit and wasted shot', () => {
    const s = scoreRun({ time: 20, hostiles: 5, hostilesDown: 4, friendliesHit: 1, shots: 10, shotsOnTarget: 6 });
    expect(s.penalty).toBeCloseTo(PENALTY.missedHostile + PENALTY.friendlyHit + 4 * PENALTY.wastedShot);
    expect(s.total).toBeCloseTo(20 + s.penalty);
  });

  it('keeps the best time and ignores unreadable stored values', () => {
    const data = new Map<string, string>([['killhouse.bestTime', 'garbage']]);
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(loadBest(store)).toBeNull();
    expect(saveIfBest(store, 30)).toBe(true);
    expect(saveIfBest(store, 31)).toBe(false);
    expect(saveIfBest(store, 25)).toBe(true);
    expect(loadBest(store)).toBe(25);
  });
});
