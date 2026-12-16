// Pure accuracy math. No Three.js / Rapier here so it can be unit tested.

export type Stance = 'standing' | 'crouching';

export interface SpreadInput {
  stance: Stance;
  /** Horizontal speed in m/s. */
  speed: number;
  /** 0 = hip, 1 = fully aimed down sights. */
  ads: number;
  /** Accumulated bloom from sustained fire, in degrees. */
  bloom: number;
  /** Moving slowly on purpose (slow walk / light stick push). */
  slow?: boolean;
  /** 0 = normal, 1 = fully focused (the light zoom). */
  focus?: number;
}

export const SPREAD = {
  standingDeg: 1.6,
  crouchingDeg: 0.9,
  /** Extra degrees per m/s of movement. */
  movePerMps: 0.9,
  /** Deliberate movement costs less accuracy: these scale the movement penalty. */
  slowMoveMul: 0.35,
  crouchMoveMul: 0.6,
  /** Focus multiplies the whole cone by this at focus = 1. */
  focusMul: 0.75,
  /** ADS multiplies the whole cone by this at ads = 1. */
  adsMul: 0.25,
  maxDeg: 8,
  bloomPerShotDeg: 0.45,
  bloomMaxDeg: 3.5,
  /** Bloom recovered per second. */
  bloomRecoveryDegPerSec: 6,
};

/** Half-angle of the shot cone in degrees. */
export function spreadDegrees(i: SpreadInput): number {
  const crouched = i.stance === 'crouching';
  const base = crouched ? SPREAD.crouchingDeg : SPREAD.standingDeg;
  const moveMul = (crouched ? SPREAD.crouchMoveMul : 1) * (i.slow ? SPREAD.slowMoveMul : 1);
  const raw = base + i.speed * SPREAD.movePerMps * moveMul + i.bloom;
  const mul = (1 + (SPREAD.adsMul - 1) * clamp01(i.ads)) * (1 + (SPREAD.focusMul - 1) * clamp01(i.focus ?? 0));
  return Math.min(raw * mul, SPREAD.maxDeg);
}

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

export function addBloom(bloom: number): number {
  return Math.min(bloom + SPREAD.bloomPerShotDeg, SPREAD.bloomMaxDeg);
}

export function recoverBloom(bloom: number, dt: number): number {
  return Math.max(0, bloom - SPREAD.bloomRecoveryDegPerSec * dt);
}

/**
 * Sample a direction offset inside a cone of `halfAngleDeg`.
 * Returns yaw/pitch offsets in radians. Uses sqrt(r) so hits are uniform over the disc.
 */
export function sampleCone(halfAngleDeg: number, rng: () => number = Math.random): { yaw: number; pitch: number } {
  const r = Math.sqrt(rng()) * (halfAngleDeg * Math.PI) / 180;
  const theta = rng() * Math.PI * 2;
  return { yaw: Math.cos(theta) * r, pitch: Math.sin(theta) * r };
}
