// First-person controller: Rapier kinematic character controller + camera rig (stance, lean, ADS).
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Input } from './input';
import { GAIT, advancePhase, bobOffset, footfallsBetween, stepSpring, type Gait, type Spring } from './headBob';
import type { Stance } from './ballistics';

const RADIUS = 0.3;
const HALF = { standing: 0.6, crouching: 0.3 }; // capsule half-heights → 1.8m / 1.2m tall
const EYE = { standing: 1.65, crouching: 1.05 };
const SPEED = { sprint: 5.6, run: 3.4, slow: 1.1, crouch: 1.4, crouchSlow: 0.7 }; // m/s; deliberate, not arena-shooter fast
const ADS_SPEED_MUL = 0.6;
const ACCEL = 14; // how fast velocity reaches the target speed
const GRAVITY = 20;
const LEAN = { dist: 0.38, roll: THREE.MathUtils.degToRad(13), speed: 7 };
const FOV = { hip: 75, focus: 63, ads: 52, sprintAdd: 6 };
const FREE_LOOK = { yaw: THREE.MathUtils.degToRad(110), pitch: THREE.MathUtils.degToRad(65), returnSpeed: 10 };
const SENS = 0.0022;
/** Weight dip: a spring the camera sags on. Stopping and landing kick it; it settles back. */
const DIP = { stiffness: 140, damping: 18, stop: 0.06, land: 0.2, minLand: 2.5, max: 0.09 };
/** Footstep loudness per gait (0..1). */
const STEP_LOUDNESS = { sprint: 1, walk: 0.6, crouch: 0.3, slow: 0.22 };

export class Player {
  readonly camera: THREE.PerspectiveCamera;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;

  yaw = 0;
  pitch = 0;
  stance: Stance = 'standing';
  /** 0..1 aim-down-sights blend. */
  ads = 0;
  /** Rifle lowered (low ready). Firing or aiming brings it back up. */
  lowReady = false;
  /** 0..1 blend toward the low-ready pose. */
  lowBlend = 0;
  /** 0..1 blend for focus (light zoom, sights stay down). */
  focus = 0;
  /** -1..1 lean blend (negative = left). */
  lean = 0;
  /** Actual horizontal speed after collisions, m/s. */
  speed = 0;
  /** Moving slowly on purpose (Alt, or a light stick push). */
  slow = false;
  sprinting = false;
  /** 0..1 blend for sprint pose / FOV. */
  sprintBlend = 0;
  /** Head rotation relative to aim while free-looking, radians. */
  freeYaw = 0;
  freePitch = 0;
  grounded = true;

  private vel = new THREE.Vector3();
  private eye: number = EYE.standing;
  /** Head bob: step phase, how strongly it shows (eases with speed), and the gait it's blending toward. */
  private bobPhase = 0;
  private bobAmount = 0;
  private gait: Gait = { ...GAIT.walk };
  private bobRoll = 0;
  private dip: Spring = { x: 0, v: 0 };
  private wasGrounded = true;
  private lastHSpeed = 0;
  private steps = 0;
  /** Called on each footfall with loudness 0..1 and which foot (-1 left, 1 right). */
  onStep?: (loudness: number, side: number) => void;
  /** Called on landing with impact speed, m/s. */
  onLand?: (impact: number) => void;

  constructor(
    private world: RAPIER.World,
    spawn: THREE.Vector3,
  ) {
    this.camera = new THREE.PerspectiveCamera(FOV.hip, innerWidth / innerHeight, 0.03, 200);
    // Body origin sits at the feet; the capsule is offset up from it so crouching just shrinks it.
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y + 0.05, spawn.z),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(HALF.standing, RADIUS).setTranslation(0, HALF.standing + RADIUS, 0),
      this.body,
    );
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.35, 0.2, false);
    this.controller.enableSnapToGround(0.3);
    this.controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(45));
  }

  /** recoil: extra pitch/yaw (radians) layered on top of aim, owned by the weapon. */
  update(dt: number, input: Input, canAds: boolean, recoil: { pitch: number; yaw: number }): void {
    // --- Look: free look turns the head only; aim (and the rifle) stays put ---
    const sens = SENS * THREE.MathUtils.lerp(1, 0.6, this.ads) * THREE.MathUtils.lerp(1, 0.85, this.focus);
    if (input.freeLook) {
      this.freeYaw = THREE.MathUtils.clamp(this.freeYaw - input.lookDx * SENS, -FREE_LOOK.yaw, FREE_LOOK.yaw);
      this.freePitch = THREE.MathUtils.clamp(this.freePitch - input.lookDy * SENS, -FREE_LOOK.pitch, FREE_LOOK.pitch);
    } else {
      this.yaw -= input.lookDx * sens;
      this.pitch -= input.lookDy * sens;
      this.freeYaw = THREE.MathUtils.damp(this.freeYaw, 0, FREE_LOOK.returnSpeed, dt);
      this.freePitch = THREE.MathUtils.damp(this.freePitch, 0, FREE_LOOK.returnSpeed, dt);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.5, 1.5);

    // --- Stance ---
    if (input.pressed('crouch')) this.setStance(this.stance === 'standing' ? 'crouching' : 'standing');
    this.eye = THREE.MathUtils.damp(this.eye, EYE[this.stance], 12, dt);

    // --- Sprint: forward only, standing, not shooting or aiming ---
    const mag = Math.min(Math.hypot(input.move.x, input.move.y), 1);
    this.sprinting =
      input.sprint && this.stance === 'standing' && input.move.y > 0.5 * mag && mag > 0.5 && !input.fire && !input.ads;
    this.sprintBlend = THREE.MathUtils.damp(this.sprintBlend, this.sprinting ? 1 : 0, 10, dt);

    // --- Low ready: toggle; the trigger or ADS snaps the rifle back up. Sprint overrides the pose. ---
    if (input.pressed('lowReady')) this.lowReady = !this.lowReady;
    if (input.fire || input.ads) this.lowReady = false;
    const lowGoal = this.lowReady && !this.sprinting ? 1 : 0;
    this.lowBlend = THREE.MathUtils.damp(this.lowBlend, lowGoal, lowGoal ? 8 : 16, dt);

    // --- ADS ---
    const adsGoal = canAds && input.ads && !this.sprinting ? 1 : 0;
    this.ads = THREE.MathUtils.damp(this.ads, adsGoal, 14, dt);
    // --- Focus: a light zoom from the hip. ADS takes over when both are held. ---
    const focusGoal = input.focus && !this.sprinting && adsGoal === 0 ? 1 : 0;
    this.focus = THREE.MathUtils.damp(this.focus, focusGoal, 10, dt);
    const hipFov = THREE.MathUtils.lerp(FOV.hip, FOV.focus, this.focus);
    const fov = THREE.MathUtils.lerp(hipFov, FOV.ads, this.ads) + FOV.sprintAdd * this.sprintBlend;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // --- Move ---
    const crouched = this.stance === 'crouching';
    let max = this.sprinting
      ? SPEED.sprint
      : input.slow
        ? crouched ? SPEED.crouchSlow : SPEED.slow
        : crouched ? SPEED.crouch : SPEED.run;
    max *= THREE.MathUtils.lerp(1, ADS_SPEED_MUL, this.ads);
    // A light stick push scales speed down, so slow walking is natural on a controller.
    max *= mag;
    this.slow = !this.sprinting && mag > 0 && (input.slow || mag < 0.5);

    const wish = new THREE.Vector3(input.move.x, 0, -input.move.y);
    if (wish.lengthSq() > 0) wish.normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).multiplyScalar(max);
    const k = 1 - Math.exp(-ACCEL * dt);
    this.vel.x += (wish.x - this.vel.x) * k;
    this.vel.z += (wish.z - this.vel.z) * k;
    // Grounded: no downward push. Snap-to-ground keeps us on the floor and stairs; pushing into the floor
    // every frame made the controller occasionally return zero movement (a one-frame "stick").
    this.vel.y = this.grounded ? 0 : this.vel.y - GRAVITY * dt;
    const fallSpeed = -this.vel.y;

    this.controller.computeColliderMovement(this.collider, {
      x: this.vel.x * dt,
      y: this.vel.y * dt,
      z: this.vel.z * dt,
    });
    const moved = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();
    const p = this.body.translation();
    this.body.setNextKinematicTranslation({ x: p.x + moved.x, y: p.y + moved.y, z: p.z + moved.z });
    this.speed = dt > 0 ? Math.hypot(moved.x, moved.z) / dt : 0;
    // Walls should stop us, not let velocity build up against them. Floor contacts must not:
    // copying a short floor-only frame into velocity would throw away our speed.
    if (dt > 0 && this.touchingWall()) {
      this.vel.x = moved.x / dt;
      this.vel.z = moved.z / dt;
    }
    this.updateWeight(dt, fallSpeed);

    // --- Camera rig ---
    const feet = new THREE.Vector3(p.x + moved.x, p.y + moved.y, p.z + moved.z);
    const bob = this.updateBob(dt);
    const head = feet.clone().add(new THREE.Vector3(0, this.eye + bob.y - this.dip.x, 0));

    this.updateLean(dt, input, head);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    head.addScaledVector(right, this.lean * LEAN.dist + bob.x);
    head.y -= Math.abs(this.lean) * 0.06;

    this.camera.position.copy(head);
    this.camera.rotation.set(
      this.pitch + this.freePitch + recoil.pitch - this.dip.x * 0.35, // the head nods into a landing
      this.yaw + this.freeYaw + recoil.yaw,
      -this.lean * LEAN.roll + this.bobRoll,
      'YXZ',
    );
  }

  /** Step-driven head bob. Returns the positional offset; stores roll in bobRoll. */
  private updateBob(dt: number): { x: number; y: number } {
    const crouched = this.stance === 'crouching';
    const [target, refSpeed] = this.sprinting
      ? [GAIT.sprint, SPEED.sprint]
      : crouched
        ? [GAIT.crouch, SPEED.crouch]
        : this.slow
          ? [GAIT.slow, SPEED.slow]
          : [GAIT.walk, SPEED.run];
    // Blend gait parameters so switching (walk -> sprint, stand -> crouch) never pops.
    const g = this.gait;
    g.stride = THREE.MathUtils.damp(g.stride, target.stride, 6, dt);
    g.v = THREE.MathUtils.damp(g.v, target.v, 6, dt);
    g.h = THREE.MathUtils.damp(g.h, target.h, 6, dt);
    g.roll = THREE.MathUtils.damp(g.roll, target.roll, 6, dt);

    if (this.grounded) {
      const before = this.bobPhase;
      this.bobPhase = advancePhase(this.bobPhase, this.speed * dt, g.stride);
      if (footfallsBetween(before, this.bobPhase) > 0 && this.speed > 0.3) {
        const loud = this.sprinting ? STEP_LOUDNESS.sprint : crouched ? STEP_LOUDNESS.crouch : this.slow ? STEP_LOUDNESS.slow : STEP_LOUDNESS.walk;
        this.onStep?.(loud * Math.min(this.speed / refSpeed, 1), ++this.steps % 2 ? 1 : -1);
      }
    }
    this.bobAmount = THREE.MathUtils.damp(this.bobAmount, Math.min(this.speed / refSpeed, 1), 8, dt);
    // Steady the head when aiming; a little when focusing.
    const k = this.bobAmount * (1 - 0.85 * this.ads) * (1 - 0.4 * this.focus);
    const o = bobOffset(this.bobPhase, g);
    this.bobRoll = o.roll * k;
    return { x: o.x * k, y: o.y * k };
  }

  /** Weight: losing speed or landing sags the camera on a spring, so the body feels like it has mass. */
  private updateWeight(dt: number, fallSpeed: number): void {
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded) {
      if (!this.wasGrounded && fallSpeed > DIP.minLand) {
        this.dip.v += fallSpeed * DIP.land;
        this.onLand?.(fallSpeed);
      }
      // Speed shed this frame (stopping, slowing, a wall): a small forward-and-down sag.
      this.dip.v += Math.max(0, this.lastHSpeed - hSpeed) * DIP.stop;
    }
    this.wasGrounded = this.grounded;
    this.lastHSpeed = hSpeed;
    stepSpring(this.dip, dt, DIP.stiffness, DIP.damping);
    this.dip.x = THREE.MathUtils.clamp(this.dip.x, -DIP.max * 0.3, DIP.max);
  }

  /** Step phase and strength, so the rifle can bob in time with the head. */
  get stepBob(): { phase: number; amount: number } {
    return { phase: this.bobPhase, amount: this.bobAmount };
  }

  /** Current weight dip, metres (positive = sagging). */
  get weightDip(): number {
    return this.dip.x;
  }

  /** Did this frame's move hit anything steeper than walkable ground? */
  private touchingWall(): boolean {
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const n = this.controller.computedCollision(i)?.normal1;
      if (n && Math.abs(n.y) < 0.7) return true;
    }
    return false;
  }

  /** Where the rifle points: camera orientation without free look. */
  aimQuaternion(recoil: { pitch: number; yaw: number }): THREE.Quaternion {
    const e = new THREE.Euler(this.pitch + recoil.pitch, this.yaw + recoil.yaw, -this.lean * LEAN.roll + this.bobRoll, 'YXZ');
    return new THREE.Quaternion().setFromEuler(e);
  }

  get freeLooking(): boolean {
    return Math.abs(this.freeYaw) + Math.abs(this.freePitch) > 0.02;
  }

  private updateLean(dt: number, input: Input, head: THREE.Vector3): void {
    const dir = input.lean;
    let goal = dir;
    if (dir !== 0) {
      // Don't lean the camera through walls: limit by a sideways ray from the head.
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(dir);
      const ray = new RAPIER.Ray(head, right);
      const hit = this.world.castRay(ray, LEAN.dist + 0.2, true, undefined, undefined, this.collider);
      if (hit) goal = dir * THREE.MathUtils.clamp((hit.timeOfImpact - 0.2) / LEAN.dist, 0, 1);
    }
    this.lean = THREE.MathUtils.damp(this.lean, goal, LEAN.speed, dt);
  }

  private setStance(next: Stance): void {
    if (next === 'standing') {
      // Need headroom to stand: ray up from the top of the crouched capsule.
      const p = this.body.translation();
      const top = 2 * (HALF.crouching + RADIUS);
      const needed = 2 * (HALF.standing - HALF.crouching) + 0.05;
      for (const [ox, oz] of [[0, 0], [RADIUS * 0.7, 0], [-RADIUS * 0.7, 0], [0, RADIUS * 0.7], [0, -RADIUS * 0.7]]) {
        const ray = new RAPIER.Ray({ x: p.x + ox, y: p.y + top - 0.05, z: p.z + oz }, { x: 0, y: 1, z: 0 });
        if (this.world.castRay(ray, needed, true, undefined, undefined, this.collider)) return;
      }
    }
    this.stance = next;
    const half = HALF[next];
    this.collider.setHalfHeight(half);
    this.collider.setTranslationWrtParent({ x: 0, y: half + RADIUS, z: 0 });
  }

  resize(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
}
