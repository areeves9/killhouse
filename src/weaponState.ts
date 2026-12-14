// Pure weapon state machine: ammo, fire rate, reload. Time is passed in, never read.

export type FireMode = 'auto' | 'semi';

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
  /** Semi-auto needs the trigger released between shots. */
  private triggerHeld = false;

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
    if (!held || this.reloading || this.mag <= 0 || now < this.nextShotAt) return false;
    if (this.mode === 'semi' && !pressedThisFrame) return false;
    this.mag -= 1;
    this.nextShotAt = now + 60 / this.spec.rpm;
    return true;
  }

  /** Returns true if a reload started. */
  reload(now: number): boolean {
    if (this.reloading || this.mag >= this.spec.magSize || this.reserve <= 0) return false;
    this.reloadEndsAt = now + this.spec.reloadTime;
    return true;
  }

  toggleMode(): void {
    this.mode = this.mode === 'auto' ? 'semi' : 'auto';
  }

  refill(): void {
    this.mag = this.spec.magSize;
    this.reserve = this.spec.reserve;
    this.reloadEndsAt = null;
  }
}
