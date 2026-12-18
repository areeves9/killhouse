// Timed course run: start pad -> pop-up zones -> exit gate, scored as time plus penalties.
// Pure logic (no Three.js) so it can be unit tested.

/** Axis-aligned area on the floor plan, metres. */
export interface Area {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export const inArea = (a: Area, x: number, z: number): boolean => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1;

export interface Course {
  start: Area;
  exit: Area;
  /** Walking into a zone pops up its targets, once per run. */
  zones: { id: string; area: Area }[];
}

export type RunPhase = 'idle' | 'ready' | 'running' | 'finished';
export type RunEvent = { type: 'ready' } | { type: 'start' } | { type: 'zone'; id: string } | { type: 'finish'; time: number }
  | { type: 'dead' };

export class RunTracker {
  phase: RunPhase = 'idle';
  /** Seconds since leaving the start pad (frozen once finished). */
  time = 0;
  private triggered = new Set<string>();

  constructor(private course: Course) {}

  /** Call every frame with the player's floor position. Pass dt = 0 while paused. */
  update(dt: number, x: number, z: number): RunEvent[] {
    const onPad = inArea(this.course.start, x, z);
    switch (this.phase) {
      case 'idle':
      case 'finished':
        if (!onPad) return [];
        this.phase = 'ready';
        this.time = 0;
        this.triggered.clear();
        return [{ type: 'ready' }];
      case 'ready':
        if (onPad) return [];
        this.phase = 'running';
        return [{ type: 'start' }];
      case 'running': {
        this.time += dt;
        const events: RunEvent[] = [];
        for (const zone of this.course.zones) {
          if (!this.triggered.has(zone.id) && inArea(zone.area, x, z)) {
            this.triggered.add(zone.id);
            events.push({ type: 'zone', id: zone.id });
          }
        }
        if (inArea(this.course.exit, x, z)) {
          this.phase = 'finished';
          events.push({ type: 'finish', time: this.time });
        }
        return events;
      }
    }
  }

  /** The player died: a running run ends as a fail. No-op in any other phase. */
  fail(): RunEvent[] {
    if (this.phase !== 'running') return [];
    this.phase = 'finished';
    return [{ type: 'dead' }];
  }

  /** Back to free practice; standing on the pad arms a new run. */
  abort(): void {
    this.phase = 'idle';
    this.time = 0;
    this.triggered.clear();
  }
}

/** Seconds added to the run time. */
export const PENALTY = { missedHostile: 5, friendlyHit: 10, wastedShot: 0.5 };

export interface RunTally {
  time: number;
  hostiles: number;
  hostilesDown: number;
  friendliesHit: number;
  shots: number;
  /** Shots that hit any target. */
  shotsOnTarget: number;
  /** The player died during the run. */
  dead?: boolean;
}

export interface RunScore {
  time: number;
  missedHostiles: number;
  friendliesHit: number;
  wastedShots: number;
  penalty: number;
  /** Infinity for a dead run. */
  total: number;
  dead: boolean;
}

export function scoreRun(t: RunTally): RunScore {
  const missedHostiles = Math.max(0, t.hostiles - t.hostilesDown);
  const wastedShots = Math.max(0, t.shots - t.shotsOnTarget);
  const penalty =
    missedHostiles * PENALTY.missedHostile + t.friendliesHit * PENALTY.friendlyHit + wastedShots * PENALTY.wastedShot;
  const dead = t.dead === true;
  return {
    time: t.time,
    missedHostiles,
    friendliesHit: t.friendliesHit,
    wastedShots,
    penalty,
    total: dead ? Infinity : t.time + penalty,
    dead,
  };
}

const BEST_KEY = 'killhouse.bestTime';

/** Best total so far, or null if none (or the stored value is unreadable). */
export function loadBest(store: Pick<Storage, 'getItem'>): number | null {
  const v = Number.parseFloat(store.getItem(BEST_KEY) ?? '');
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Saves `total` if it beats the best. Returns true for a new best. Non-finite totals (dead runs) never count. */
export function saveIfBest(store: Pick<Storage, 'getItem' | 'setItem'>, total: number): boolean {
  if (!Number.isFinite(total)) return false;
  const best = loadBest(store);
  if (best !== null && best <= total) return false;
  store.setItem(BEST_KEY, total.toFixed(3));
  return true;
}
