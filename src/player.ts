// First-person controller: Rapier kinematic character controller + camera rig (stance, lean, ADS).
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Input } from './input';
import type { Stance } from './ballistics';

const RADIUS = 0.3;
const HALF = { standing: 0.6, crouching: 0.3 }; // capsule half-heights → 1.8m / 1.2m tall
const EYE = { standing: 1.65, crouching: 1.05 };
const SPEED = { run: 3.4, walk: 1.7, crouch: 1.4 }; // m/s; deliberate, not arena-shooter fast
const ADS_SPEED_MUL = 0.6;
const ACCEL = 14; // how fast velocity reaches the target speed
const GRAVITY = 20;
const LEAN = { dist: 0.38, roll: THREE.MathUtils.degToRad(13), speed: 7 };
const FOV = { hip: 75, ads: 52 };
const SENS = 0.0022;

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
  /** -1..1 lean blend (negative = left). */
  lean = 0;
  /** Actual horizontal speed after collisions, m/s. */
  speed = 0;
  walking = false;
  grounded = true;

  private vel = new THREE.Vector3();
  private eye: number = EYE.standing;
  private bob = 0;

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
    // --- Look ---
    const sens = SENS * THREE.MathUtils.lerp(1, 0.6, this.ads);
    this.yaw -= input.mouseDx * sens;
    this.pitch -= input.mouseDy * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.5, 1.5);

    // --- Stance ---
    if (input.wasPressed('KeyC')) this.setStance(this.stance === 'standing' ? 'crouching' : 'standing');
    this.eye = THREE.MathUtils.damp(this.eye, EYE[this.stance], 12, dt);

    // --- ADS ---
    const adsGoal = canAds && input.rmb ? 1 : 0;
    this.ads = THREE.MathUtils.damp(this.ads, adsGoal, 14, dt);
    const fov = THREE.MathUtils.lerp(FOV.hip, FOV.ads, this.ads);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // --- Move ---
    const fwd = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const strafe = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);
    this.walking = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    let max = this.stance === 'crouching' ? SPEED.crouch : this.walking ? SPEED.walk : SPEED.run;
    max *= THREE.MathUtils.lerp(1, ADS_SPEED_MUL, this.ads);

    const wish = new THREE.Vector3(strafe, 0, -fwd);
    if (wish.lengthSq() > 0) wish.normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).multiplyScalar(max);
    const k = 1 - Math.exp(-ACCEL * dt);
    this.vel.x += (wish.x - this.vel.x) * k;
    this.vel.z += (wish.z - this.vel.z) * k;
    this.vel.y = this.grounded ? -1 : this.vel.y - GRAVITY * dt;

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
    // Walls should stop us, not let velocity build up against them.
    if (dt > 0) {
      this.vel.x = moved.x / dt;
      this.vel.z = moved.z / dt;
    }

    // --- Camera rig ---
    const feet = new THREE.Vector3(p.x + moved.x, p.y + moved.y, p.z + moved.z);
    this.bob += this.speed * dt * 2.2;
    const bobY = Math.sin(this.bob * 2) * 0.012 * Math.min(this.speed / SPEED.run, 1) * (1 - this.ads);
    const head = feet.clone().add(new THREE.Vector3(0, this.eye + bobY, 0));

    this.updateLean(dt, input, head);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    head.addScaledVector(right, this.lean * LEAN.dist);
    head.y -= Math.abs(this.lean) * 0.06;

    this.camera.position.copy(head);
    this.camera.rotation.set(this.pitch + recoil.pitch, this.yaw + recoil.yaw, -this.lean * LEAN.roll, 'YXZ');
  }

  private updateLean(dt: number, input: Input, head: THREE.Vector3): void {
    const dir = (input.isDown('KeyE') ? 1 : 0) - (input.isDown('KeyQ') ? 1 : 0);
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

  /** Horizontal unit vector the player faces (ignores pitch). */
  forward(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  resize(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
}
