import { describe, expect, it, vi } from 'vitest';
import { RunTracker, saveIfBest, scoreRun, type Course } from './run';

const course: Course = {
  start: { x0: -1, z0: -1, x1: 1, z1: 1 },
  exit: { x0: 9, z0: -1, x1: 11, z1: 1 },
  zones: [{ id: 'a', area: { x0: 4, z0: -1, x1: 6, z1: 1 } }],
};

const tally = { time: 20, hostiles: 5, hostilesDown: 4, friendliesHit: 1, shots: 10, shotsOnTarget: 6 };

function running(): RunTracker {
  const r = new RunTracker(course);
  r.update(0, 0, 0); // ready
  r.update(0.1, 2, 0); // start
  expect(r.phase).toBe('running');
  return r;
}

function fakeStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
  };
}

describe('RunTracker.fail', () => {
  // AC-1
  it('ends a running run as dead', () => {
    const r = running();
    expect(r.fail()).toEqual([{ type: 'dead' }]);
    expect(r.phase).toBe('finished');
  });

  // AC-1
  it('does nothing when no run is in progress', () => {
    const idle = new RunTracker(course);
    expect(idle.fail()).toEqual([]);
    expect(idle.phase).toBe('idle');

    const ready = new RunTracker(course);
    ready.update(0, 0, 0);
    expect(ready.fail()).toEqual([]);
    expect(ready.phase).toBe('ready');

    const finished = running();
    finished.update(1, 10, 0); // reach the exit
    expect(finished.phase).toBe('finished');
    expect(finished.fail()).toEqual([]);
    expect(finished.phase).toBe('finished');

    const dead = running();
    dead.fail();
    expect(dead.fail()).toEqual([]); // dies only once
    expect(dead.phase).toBe('finished');
  });
});

describe('dead runs', () => {
  // AC-2
  it('scores a dead run as dead with an infinite total', () => {
    const s = scoreRun({ ...tally, dead: true });
    expect(s.dead).toBe(true);
    expect(s.total).toBe(Infinity);
  });

  // AC-2
  it('never saves an infinite total as the best', () => {
    const empty = fakeStore();
    expect(saveIfBest(empty, Infinity)).toBe(false);
    expect(empty.setItem).not.toHaveBeenCalled();

    const withBest = fakeStore({ 'killhouse.bestTime': '30' });
    expect(saveIfBest(withBest, Infinity)).toBe(false);
    expect(withBest.setItem).not.toHaveBeenCalled();
  });

  // AC-3
  it('scores a tally without dead (or dead: false) exactly as before, plus dead: false', () => {
    const expected = { time: 20, missedHostiles: 1, friendliesHit: 1, wastedShots: 4, penalty: 17, total: 37, dead: false };
    expect(scoreRun(tally)).toEqual(expected);
    expect(scoreRun({ ...tally, dead: false })).toEqual(expected);
  });
});
