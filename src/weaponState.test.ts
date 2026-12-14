import { describe, expect, it } from 'vitest';
import { WeaponState } from './weaponState';

const spec = { magSize: 3, reserve: 4, rpm: 600, reloadTime: 2 }; // 0.1s between shots

describe('WeaponState', () => {
  it('limits auto fire to the rated rpm', () => {
    const w = new WeaponState(spec);
    expect(w.trigger(true, 0)).toBe(true);
    expect(w.trigger(true, 0.05)).toBe(false);
    expect(w.trigger(true, 0.1)).toBe(true);
  });

  it('semi mode needs the trigger released between shots', () => {
    const w = new WeaponState(spec);
    w.toggleMode();
    expect(w.trigger(true, 0)).toBe(true);
    expect(w.trigger(true, 1)).toBe(false);
    w.trigger(false, 1.1);
    expect(w.trigger(true, 1.2)).toBe(true);
  });

  it('cannot fire on an empty magazine or mid-reload, and reload takes only what reserve holds', () => {
    const w = new WeaponState(spec);
    for (const t of [0, 0.1, 0.2]) w.trigger(true, t);
    expect(w.trigger(true, 0.3)).toBe(false);

    expect(w.reload(1)).toBe(true);
    w.update(2.9);
    expect(w.trigger(true, 2.9)).toBe(false); // still reloading
    w.update(3);
    expect([w.mag, w.reserve]).toEqual([3, 1]);

    for (const t of [4, 4.1, 4.2]) w.trigger(true, t);
    w.reload(5);
    w.update(7);
    expect([w.mag, w.reserve]).toEqual([1, 0]);
    expect(w.reload(8)).toBe(false); // nothing left
  });

  it('burst fires exactly three rounds per pull, finishing even if the trigger is released', () => {
    const w = new WeaponState(spec);
    w.mag = 10;
    w.toggleMode();
    w.toggleMode(); // auto → semi → burst
    expect(w.mode).toBe('burst');
    const shots = [0, 0.1, 0.2, 0.3, 0.4].map((t, i) => w.trigger(i === 0, t)); // released after first frame
    expect(shots).toEqual([true, true, true, false, false]);
    expect(w.trigger(true, 1)).toBe(true); // new pull starts a new burst
  });
});
