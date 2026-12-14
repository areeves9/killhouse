// Pure weapon state machine: ammo, fire rate, reload. Time is passed in, never read.

export type FireMode = 'auto' | 'semi' | 'burst';

export const BURST_SIZE = 3;
const MODE_CYCLE: FireMode[] = ['auto', 'semi', 'burst'];

export interface WeaponSpec {
  magSize: number;
  reserve: number;
  rpm: number;
  reloadTime: number;
}

export const RIFLE: WeaponSpec = { magSize: 30, reserve: 90, rpm: 750, reloadTime: 2.2 };

export class WeaponState {
  mag: number;
  reserve: number;
  mode: FireMode = 'auto';
  private nextShotAt = 0;
  private reloadEndsAt: number | null = null;
  /** Semi and burst need the trigger released between pulls. */
  private triggerHeld = false;
  /** Rounds left in the current burst; a burst finishes even if the trigger is released. */
  private burstLeft = 0;

  constructor(readonly spec: WeaponSpec = RIFLE) {
    this.mag = spec.magSize;
    this.reserve = spec.reserve;
  }

  get reloading(): boolean {
    return this.reloadEndsAt !== null;
  }

  /** Advance timers. Call every frame before trigger(). */
  update(now: number): void {
    if (this.reloadEndsAt !== null && now >= this.reloadEndsAt) {
      const take = Math.min(this.spec.magSize - this.mag, this.reserve);
      this.mag += take;
      this.reserve -= take;
      this.reloadEndsAt = null;
    }
  }

  /** Report trigger state for this frame. Returns true if a round fires. */
  trigger(held: boolean, now: number): boolean {
    const pressedThisFrame = held && !this.triggerHeld;
    this.triggerHeld = held;
    if (this.mode === 'burst' && pressedThisFrame && this.burstLeft === 0) this.burstLeft = BURST_SIZE;

    const wants = this.mode === 'auto' ? held : this.mode === 'semi' ? pressedThisFrame : this.burstLeft > 0;
    if (!wants || this.reloading || now < this.nextShotAt) return false;
    if (this.mag <= 0) {
      this.burstLeft = 0;
      return false;
    }
    if (this.mode === 'burst') this.burstLeft -= 1;
    this.mag -= 1;
    this.nextShotAt = now + 60 / this.spec.rpm;
    return true;
  }

  /** Returns true if a reload started. */
  reload(now: number): boolean {
    if (this.reloading || this.mag >= this.spec.magSize || this.reserve <= 0) return false;
    this.reloadEndsAt = now + this.spec.reloadTime;
    this.burstLeft = 0;
    return true;
  }

  /** Cycles auto → semi → burst → auto. */
  toggleMode(): void {
    this.mode = MODE_CYCLE[(MODE_CYCLE.indexOf(this.mode) + 1) % MODE_CYCLE.length];
    this.burstLeft = 0;
  }

  refill(): void {
    this.mag = this.spec.magSize;
    this.reserve = this.spec.reserve;
    this.reloadEndsAt = null;
  }
}
