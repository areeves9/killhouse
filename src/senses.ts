// Pure helpers for building enemy Senses: facing angles and noise falloff. No Three.js / Rapier,
// so they can be unit tested. main.ts feeds them positions and applies the result.

export interface Point {
  x: number;
  z: number;
}

/** How far the player's noises carry (metres) and how loud a shot is (0..1, before falloff). */
export const HEARING = {
  /** Footsteps fade to nothing here. Sprint (1.0) is heard to ~8 m, walk (0.6) to ~5 m, crouch/slow never. */
  stepRadius: 12,
  /** A gunshot fades to nothing here; at loudness 1 it is heard (>= AI.hearThreshold) out to ~26 m. */
  shotRadius: 40,
  shotLoudness: 1,
};

/** The rotation.y that makes an enemy model (facing +z at yaw 0) look from `from` toward `to`. */
export function yawTo(from: Point, to: Point): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** Wraps an angle into (-PI, PI]. */
export function wrapAngle(a: number): number {
  const w = a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
  return w === -Math.PI ? Math.PI : w;
}

/**
 * Signed angle from the enemy's facing to the player, in (-PI, PI]: 0 straight ahead,
 * positive toward +x at yaw 0. `enemyYaw + result` faces the player.
 */
export function angleToPlayer(enemy: Point, enemyYaw: number, player: Point): number {
  return wrapAngle(yawTo(enemy, player) - enemyYaw);
}

/** Loudness (0..1) heard `distance` metres from a noise of `loudness`: linear fade, silent at `radius`. */
export function noiseAt(loudness: number, distance: number, radius: number): number {
  if (distance >= radius || radius <= 0) return 0;
  return Math.min(loudness, 1) * (1 - Math.max(distance, 0) / radius);
}
