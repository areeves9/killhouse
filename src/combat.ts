// Pure combat logic: enemy brain, perception, hit chance and health. No Three.js / Rapier
// here so it can be unit tested. Senses and rng are injected; callers apply the actions.

import type { Stance } from './ballistics';

export type EnemyState = 'idle' | 'alert' | 'engaging' | 'dead';

export interface Senses {
  /** Clear line of sight to the player. */
  los: boolean;
  /** Angle between the enemy's facing and the player, radians (-PI..PI). */
  angleToPlayer: number;
  /** Distance to the player in metres. */
  distance: number;
  /** Footstep loudness at the enemy after falloff, 0..1. */
  noise: number;
  playerStance: Stance;
  /** Player horizontal speed in m/s. */
  playerSpeed: number;
}

export interface EnemyAction {
  turnTo: boolean;
  fire: boolean;
}

export const AI = {
  /** Idle field of view; becomes 360 once alert. */
  viewConeDeg: 110,
  sightRange: 25,
  /** Noise (0..1, after falloff) at or above this is heard. Crouched/slow steps sit below it. */
  hearThreshold: 0.35,
  reactionSec: {
    base: 0.5,
    crouchMul: 1.6,
    slowMul: 1.5,
    perMetre: 0.03,
    alertMul: 0.5,
  },
  fireIntervalSec: 0.6,
  hitChance: {
    base: 0.7,
    crouchMul: 0.7,
    movingMul: 0.6,
    perMetre: 0.02,
    min: 0.05,
  },
};

export const DAMAGE = {
  playerHp: 100,
  enemyHp: 100,
  enemyShot: 40,
  playerShot: 60,
  headshotMul: 2,
};

/** At or below this speed (m/s) the player counts as creeping (slow walk is 1.1, walk 3.4). */
const SLOW_SPEED = 2;

/** Seconds from first perceiving the player to opening fire. `alert` applies AI.reactionSec.alertMul. */
export function reactionDelay(s: Senses, alert = false): number {
  const r = AI.reactionSec;
  let t = r.base;
  if (s.playerStance === 'crouching') t *= r.crouchMul;
  if (s.playerSpeed <= SLOW_SPEED) t *= r.slowMul;
  t *= 1 + r.perMetre * s.distance;
  if (alert) t *= r.alertMul;
  return t;
}

/** Probability a single enemy shot hits the player, clamped to [min, base]. */
export function enemyHitChance(s: Senses): number {
  const h = AI.hitChance;
  let p = h.base;
  if (s.playerStance === 'crouching') p *= h.crouchMul;
  if (s.playerSpeed > 0) p *= h.movingMul;
  p -= h.perMetre * s.distance;
  return Math.min(h.base, Math.max(h.min, p));
}

export function canPerceive(s: Senses, state: EnemyState): boolean {
  const coneDeg = state === 'alert' || state === 'engaging' ? 360 : AI.viewConeDeg;
  const halfCone = (coneDeg * Math.PI) / 360;
  const sees = Math.abs(s.angleToPlayer) <= halfCone && s.los && s.distance <= AI.sightRange;
  return sees || s.noise >= AI.hearThreshold;
}

export class Health {
  hp: number;
  readonly max: number;

  constructor(max: number) {
    this.max = max;
    this.hp = max;
  }

  /** Returns true only on the hit that takes hp to zero or below. */
  hit(n: number): boolean {
    if (this.hp <= 0) return false;
    this.hp -= n;
    return this.hp <= 0;
  }

  reset(): void {
    this.hp = this.max;
  }
}

export class EnemyBrain {
  state: EnemyState = 'idle';
  asleep = true;

  private readonly health = new Health(DAMAGE.enemyHp);
  /** Seconds left before the enemy may fire; null when not armed (no sighting yet). */
  private reaction: number | null = null;
  private fireCooldown = 0;

  wake(): void {
    this.asleep = false;
  }

  /** Returns true exactly once, on the hit that kills. */
  damage(n: number): boolean {
    const killed = this.health.hit(n);
    if (killed) this.state = 'dead';
    return killed;
  }

  reset(): void {
    this.health.reset();
    this.state = 'idle';
    this.asleep = true;
    this.reaction = null;
    this.fireCooldown = 0;
  }

  update(dt: number, s: Senses, _rng: () => number): EnemyAction {
    const action: EnemyAction = { turnTo: false, fire: false };
    if (this.asleep || this.state === 'dead') return action;

    if (this.state === 'idle') {
      if (canPerceive(s, 'idle')) {
        this.state = 'alert';
        this.reaction = reactionDelay(s);
        action.turnTo = true;
      }
      return action;
    }

    if (this.state === 'alert') {
      action.turnTo = true;
      if (!s.los) {
        this.reaction = null;
        return action;
      }
      if (this.reaction === null) {
        // Re-acquiring after losing sight: faster than a first sighting.
        this.reaction = reactionDelay(s, true);
        return action;
      }
      this.reaction -= dt;
      if (this.reaction <= 0) {
        this.state = 'engaging';
        this.fireCooldown = 0;
      } else {
        return action;
      }
    }

    // engaging
    if (!s.los) {
      this.state = 'alert';
      this.reaction = null;
      action.turnTo = true;
      return action;
    }
    action.turnTo = true;
    this.fireCooldown -= dt;
    if (this.fireCooldown <= 0) {
      action.fire = true;
      this.fireCooldown = AI.fireIntervalSec;
    }
    return action;
  }
}
