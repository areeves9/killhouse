// Placeholder enemy: a ~1.8 m box humanoid with a rifle, head and torso hit colliders, and code-tween poses.
// Materials come from the shared toon()/pbr() caches, so any number of enemies adds no programs or textures.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { OUTLINE, addOutline, pbr, toon } from './surfaces';
import { look } from './look';

export type Pose = 'idle' | 'aim' | 'dead';

export interface Enemy {
  root: THREE.Group;
  head: RAPIER.Collider;
  torso: RAPIER.Collider;
  /** World position of the eyes (a line-of-sight origin). */
  eye(): THREE.Vector3;
  setYaw(rad: number): void;
  setPose(p: Pose): void;
  muzzleFlash(): void;
  /** World position of the rifle muzzle. */
  muzzle(): THREE.Vector3;
  update(dt: number): void;
  setVisible(v: boolean): void;
  setCollidable(v: boolean): void;
}

/** Pose timings in seconds. */
export const POSE = { aimSec: 0.2, fallSec: 0.4, flashSec: 0.07 };

/** Fraction of a tween done, clamped to [0,1]; a non-positive duration is already finished. */
export const tweenProgress = (elapsed: number, duration: number): number =>
  duration <= 0 ? 1 : Math.min(1, Math.max(0, elapsed / duration));

/** Ease-in fall (slow start, fast finish) over t in [0,1]. */
export const fallCurve = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c) * 0.5 + c * c * 0.5;
};

/** Linear blend from -> to, with t clamped to [0,1]. */
export const poseBlend = (from: number, to: number, t: number): number =>
  from + (to - from) * Math.min(1, Math.max(0, t));

const C = { vest: 0x4a5a3a, fatigue: 0x3a3f33, balaclava: 0x1d1f21, skin: 0x8a6a52, rifle: 0x26282b, flash: 0xffd27a };
/** Shoulder pitch (radians, positive = muzzle down). */
const RIFLE_PITCH = { idle: 1.0, aim: 0 };
const FALL_ANGLE = -Math.PI / 2; // falls backwards, pivoting at the feet
const SHOULDER_Y = 1.4;
const MUZZLE_LOCAL = new THREE.Vector3(0, -0.1, 0.8); // in the rifle pivot
const EYE_LOCAL = new THREE.Vector3(0, 1.66, 0.1);

// Hit volumes, local to the feet: half extents and centre.
const HEAD_BOX = { half: [0.12, 0.13, 0.12], y: 1.66 };
const TORSO_BOX = { half: [0.24, 0.3, 0.15], y: 1.2 };

// One flash geometry and material for every enemy: toggling visibility never allocates.
const flashGeo = new THREE.BoxGeometry(0.14, 0.14, 0.2);
const flashMat = new THREE.MeshBasicMaterial({ color: C.flash });

export function buildEnemy(scene: THREE.Scene, world: RAPIER.World, x: number, y: number, z: number, rotY: number): Enemy {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.rotation.order = 'YXZ';
  root.rotation.y = rotY;

  function part(parent: THREE.Object3D, w: number, h: number, d: number, color: number, px: number, py: number, pz: number, rough = 0.85, metal = 0): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
    m.position.set(px, py, pz);
    look.track(m, toon(color), pbr(color, rough, metal));
    m.castShadow = true;
    addOutline(m, w, h, d, OUTLINE.prop);
    parent.add(m);
    return m;
  }

  // Body
  part(root, 0.17, 0.9, 0.2, C.fatigue, -0.11, 0.45, 0); // legs
  part(root, 0.17, 0.9, 0.2, C.fatigue, 0.11, 0.45, 0);
  part(root, 0.5, 0.6, 0.28, C.vest, 0, TORSO_BOX.y, 0); // torso with vest
  part(root, 0.22, 0.26, 0.24, C.balaclava, 0, HEAD_BOX.y, 0, 0.95); // head with balaclava
  part(root, 0.14, 0.05, 0.02, C.skin, 0, HEAD_BOX.y + 0.02, 0.121, 0.6); // eye slit

  // Arms and rifle swing together around the shoulders.
  const weapon = new THREE.Group();
  weapon.position.set(0, SHOULDER_Y, 0.05);
  root.add(weapon);
  part(weapon, 0.1, 0.1, 0.45, C.fatigue, -0.2, -0.08, 0.2);
  part(weapon, 0.1, 0.1, 0.45, C.fatigue, 0.2, -0.08, 0.3);
  part(weapon, 0.07, 0.1, 0.7, C.rifle, 0, -0.1, 0.45, 0.4, 0.6); // rifle
  part(weapon, 0.05, 0.16, 0.06, C.rifle, 0, -0.2, 0.35, 0.4, 0.6); // magazine

  // Muzzle flash: built once, only shown briefly.
  const flash = new THREE.Mesh(flashGeo, flashMat);
  flash.position.copy(MUZZLE_LOCAL).add(new THREE.Vector3(0, 0, 0.1));
  flash.visible = false;
  flash.raycast = () => {};
  weapon.add(flash);

  scene.add(root);

  // Colliders are free (no rigid body), like level.ts targets; setYaw keeps them aligned.
  const head = world.createCollider(RAPIER.ColliderDesc.cuboid(...(HEAD_BOX.half as [number, number, number])));
  const torso = world.createCollider(RAPIER.ColliderDesc.cuboid(...(TORSO_BOX.half as [number, number, number])));
  const q = new THREE.Quaternion();
  const off = new THREE.Vector3();
  function alignColliders(): void {
    q.setFromEuler(new THREE.Euler(0, root.rotation.y, 0));
    for (const [c, ly] of [[head, HEAD_BOX.y], [torso, TORSO_BOX.y]] as const) {
      off.set(0, ly, 0).applyQuaternion(q).add(root.position);
      c.setTranslation({ x: off.x, y: off.y, z: off.z });
      c.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
  }
  alignColliders();

  let pose: Pose = 'idle';
  let collidable = true;
  let aimElapsed = 0; // 0 = idle, POSE.aimSec = aimed
  let fallElapsed = 0; // 0 = standing, POSE.fallSec = down
  let flashLeft = 0;

  function syncColliders(): void {
    const on = collidable && pose !== 'dead';
    head.setEnabled(on);
    torso.setEnabled(on);
  }

  function applyPose(): void {
    weapon.rotation.x = poseBlend(RIFLE_PITCH.idle, RIFLE_PITCH.aim, tweenProgress(aimElapsed, POSE.aimSec));
    root.rotation.x = FALL_ANGLE * fallCurve(tweenProgress(fallElapsed, POSE.fallSec));
  }
  applyPose();

  return {
    root,
    head,
    torso,
    eye() {
      root.updateWorldMatrix(true, false);
      return root.localToWorld(EYE_LOCAL.clone());
    },
    setYaw(rad) {
      root.rotation.y = rad;
      alignColliders();
    },
    setPose(p) {
      pose = p;
      syncColliders();
    },
    muzzleFlash() {
      flashLeft = POSE.flashSec;
      flash.visible = true;
    },
    muzzle() {
      root.updateWorldMatrix(true, true);
      return weapon.localToWorld(MUZZLE_LOCAL.clone());
    },
    update(dt) {
      const aimGoal = pose === 'aim' ? POSE.aimSec : 0;
      const fallGoal = pose === 'dead' ? POSE.fallSec : 0;
      aimElapsed += Math.sign(aimGoal - aimElapsed) * Math.min(dt, Math.abs(aimGoal - aimElapsed));
      fallElapsed += Math.sign(fallGoal - fallElapsed) * Math.min(dt, Math.abs(fallGoal - fallElapsed));
      applyPose();
      if (flashLeft > 0) {
        flashLeft -= dt;
        if (flashLeft <= 0) flash.visible = false;
      }
    },
    setVisible(v) {
      root.visible = v;
    },
    setCollidable(v) {
      collidable = v;
      syncColliders();
    },
  };
}
