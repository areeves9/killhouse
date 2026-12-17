// Head bob: move the camera like a walking head, not a dolly on rails.
// Pure math (no Three.js) so it can be unit tested.
//
// `phase` advances with distance walked: one step = π radians, so footfalls land at phase = kπ.
// - Vertical: |sin| has a sharp low at each footfall (weight lands) and a rounded high mid-step.
// - Lateral: sin swings once per stride, putting the head over the planted foot; it alternates each step.
// - Roll follows the sway, very slightly.

export interface Gait {
  /** Metres per step. */
  stride: number;
  /** Vertical amplitude, metres. */
  v: number;
  /** Lateral amplitude, metres. */
  h: number;
  /** Roll amplitude, radians. */
  roll: number;
}

const deg = (d: number) => (d * Math.PI) / 180;

export const GAIT = {
  slow: { stride: 0.55, v: 0.008, h: 0.005, roll: deg(0.15) },
  walk: { stride: 0.75, v: 0.018, h: 0.011, roll: deg(0.35) },
  sprint: { stride: 0.95, v: 0.032, h: 0.018, roll: deg(0.7) },
  crouch: { stride: 0.5, v: 0.012, h: 0.009, roll: deg(0.3) },
} satisfies Record<string, Gait>;

/** Phase gained by walking `distance` metres with this stride. */
export function advancePhase(phase: number, distance: number, stride: number): number {
  return phase + (distance / stride) * Math.PI;
}

/** Camera offset for a phase. y is zero-mean so the eye height doesn't drift while walking. */
export function bobOffset(phase: number, g: Gait): { x: number; y: number; roll: number } {
  const s = Math.sin(phase);
  return {
    y: g.v * (Math.abs(s) - 2 / Math.PI),
    x: g.h * s,
    roll: -g.roll * s,
  };
}

/** Footfalls (phase = kπ) crossed while the phase went from `from` to `to`. */
export function footfallsBetween(from: number, to: number): number {
  return Math.floor(to / Math.PI) - Math.floor(from / Math.PI);
}

/** Position and velocity of a damped spring that rests at 0. */
export interface Spring {
  x: number;
  v: number;
}

/** Advance a damped spring (semi-implicit Euler: stable at game frame rates). */
export function stepSpring(s: Spring, dt: number, stiffness: number, damping: number): void {
  s.v += (-stiffness * s.x - damping * s.v) * dt;
  s.x += s.v * dt;
}
