// Rifle: viewmodel rendering, hitscan, recoil, and hit effects.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Input } from './input';
import type { Player } from './player';
import { applyEnemyHit, type Level } from './level';
import type { Sfx } from './audio';
import { look } from './look';
import { WeaponState } from './weaponState';
import { addBloom, recoverBloom, sampleCone, spreadDegrees } from './ballistics';
import { LEFT_RELOAD, MUZZLE, buildViewmodel, type Viewmodel } from './viewmodel';

const RECOIL = {
  kickPitch: 0.0095, // radians per shot
  kickYaw: 0.004,
  recoverDelay: 0.12, // seconds after the last shot before aim drifts back
  recoverRate: 7,
};
const HIP = new THREE.Vector3(0.12, -0.112, -0.5);
/** At the hip the muzzle turns slightly inward, so you see the rifle's side and the support hand. */
const HIP_YAW = 0.16;
const ADS = new THREE.Vector3(0, 0, -0.52);
/** Low-ready pose: radians of muzzle-down pitch, inward yaw, cant; plus a small drop in metres. */
const LOW_READY = { pitch: 0.4, yaw: 0.12, roll: 0.1, drop: 0 };
/** Pistol grip in gun space (after the 0.85 scale): the pivot for low ready, so the rifle tips at the hand. */
const LOW_PIVOT = new THREE.Vector3(0, -0.1, 0.09);
const LOW_TURN = new THREE.Euler();
const RANGE = 300;

export interface ShotStats {
  fired: number;
  hostileHits: number;
  friendlyHits: number;
}

export class Weapon {
  readonly state = new WeaponState();
  readonly vmScene = new THREE.Scene();
  readonly vmCamera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.01, 10);
  readonly recoil = { pitch: 0, yaw: 0 };
  readonly stats: ShotStats = { fired: 0, hostileHits: 0, friendlyHits: 0 };
  bloom = 0;
  spread = 0;
  /** Seconds since a target was hit, for the hitmarker. */
  sinceHit = 99;

  private gun!: THREE.Group;
  private vm!: Viewmodel;
  private reloadStart = 0;
  private flash: THREE.Mesh;
  private flashLight = new THREE.PointLight(0xffc070, 0, 8, 2);
  private sinceShot = 99;
  private kick = 0; // visual gun kick, decays
  private sway = new THREE.Vector2();
  private fx: HitFx;

  constructor(
    private world: RAPIER.World,
    scene: THREE.Scene,
    private player: Player,
    private level: Level,
    private sfx: Sfx,
  ) {
    this.buildViewmodel();
    this.flash = this.buildFlash();
    scene.add(this.flashLight);
    this.fx = new HitFx(scene);
  }

  update(dt: number, now: number, input: Input): void {
    const s = this.state;
    s.update(now);
    if (input.pressed('reload') && s.reload(now)) {
      this.sfx.reload(s.spec.reloadTime);
      this.reloadStart = now;
    }
    if (input.pressed('fireMode')) {
      s.toggleMode();
      this.sfx.click(1600, 0.15);
    }

    this.sinceShot += dt;
    this.sinceHit += dt;
    this.bloom = recoverBloom(this.bloom, dt);
    this.spread = spreadDegrees({
      stance: this.player.stance,
      speed: this.player.speed,
      ads: this.player.ads,
      bloom: this.bloom,
      slow: this.player.slow,
      focus: this.player.focus,
    });

    // The rifle has to come up out of the sprint or low-ready pose before it can fire.
    const wantsFire = input.fire && input.active && this.player.sprintBlend < 0.25 && this.player.lowBlend < 0.25;
    if (wantsFire && s.mag === 0 && !s.reloading && input.pressed('fire')) this.sfx.dryFire();
    if (s.trigger(wantsFire, now)) {
      this.fire();
      input.rumble(0.35, 0.7, 70);
    }

    // Aim drifts back to where you were pointing once you stop firing.
    if (this.sinceShot > RECOIL.recoverDelay) {
      const k = Math.exp(-RECOIL.recoverRate * dt);
      this.recoil.pitch *= k;
      this.recoil.yaw *= k;
    }

    this.animateViewmodel(dt, input);
    this.animateReload(now);
    this.fx.update(dt);
  }

  private fire(): void {
    const p = this.player;
    this.stats.fired++;
    this.sinceShot = 0;
    this.sfx.shot();

    // Direction: where the rifle aims (not where the head looks), jittered inside the spread cone.
    const cam = p.camera;
    const aim = p.aimQuaternion(this.recoil);
    const off = sampleCone(this.spread);
    const dir = new THREE.Vector3(Math.tan(off.yaw), Math.tan(off.pitch), -1).normalize().applyQuaternion(aim);
    const origin = cam.position.clone();

    const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(origin, dir), RANGE, true, undefined, undefined, p.collider);
    const end = origin.clone().addScaledVector(dir, hit ? hit.timeOfImpact : RANGE);

    if (hit) {
      const target = this.level.targets.get(hit.collider.handle);
      const foe = this.level.enemyByCollider.get(hit.collider.handle);
      const normal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
      if (foe && !foe.e.dead) {
        const r = applyEnemyHit(foe.e.hp, foe.head);
        foe.e.hp = r.hp;
        if (r.dead) {
          foe.e.dead = true;
          foe.e.enemy.setPose('dead'); // turns its colliders off
        }
        this.stats.hostileHits++;
        this.sinceHit = 0;
        this.sfx.hit();
        this.fx.sparks(end, normal, 0xffb070);
      } else if (target && !target.down) {
        target.down = true;
        target.hit = true;
        target.collider.setEnabled(false);
        if (target.friendly) this.stats.friendlyHits++;
        else this.stats.hostileHits++;
        this.sinceHit = 0;
        this.sfx.hit();
        this.fx.sparks(end, normal, target.friendly ? 0x6fa8ff : 0xffb070);
      } else {
        // Holes in a door ride along with it when it swings.
        this.fx.decal(end, normal, this.level.doors.get(hit.collider.handle)?.hinge);
        this.fx.sparks(end, normal, 0xfff0c0);
      }
    }

    // Tracer starts roughly at the muzzle, in world space.
    const muzzle = new THREE.Vector3()
      .lerpVectors(new THREE.Vector3(0.12, -0.1, -0.6), new THREE.Vector3(0, -0.03, -0.6), p.ads)
      .applyQuaternion(aim)
      .add(origin);
    this.fx.tracer(muzzle, end);

    // Recoil: less when crouched or aimed.
    const steady = (p.stance === 'crouching' ? 0.65 : 1) * THREE.MathUtils.lerp(1, 0.75, p.ads);
    this.recoil.pitch += RECOIL.kickPitch * steady * (0.85 + Math.random() * 0.3);
    this.recoil.yaw += (Math.random() * 2 - 1) * RECOIL.kickYaw * steady;
    this.bloom = addBloom(this.bloom);
    this.kick = 1;

    // Muzzle flash: viewmodel sprite + a world light so walls light up.
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flash.scale.setScalar(0.8 + Math.random() * 0.5);
    this.flashLight.position.copy(origin).addScaledVector(dir, 0.6);
    this.flashLight.intensity = 6;
  }

  private animateViewmodel(dt: number, input: Input): void {
    const p = this.player;
    const g = this.gun;

    this.kick = Math.max(0, this.kick - dt * 14);
    if (this.sinceShot > 0.035) this.flash.visible = false;
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 120);

    // Sway lags behind mouse movement.
    const swayTarget = new THREE.Vector2(-input.lookDx, input.lookDy).multiplyScalar(0.0004 * (1 - p.ads * 0.8));
    swayTarget.clampLength(0, 0.03);
    this.sway.lerp(swayTarget, 1 - Math.exp(-10 * dt));

    // Bob in step with the feet (same phase as the head bob): lowest at each footfall, swinging side to side
    // once per stride. Bigger when sprinting, nearly still when aiming.
    const step = p.stepBob;
    const a = step.amount * (1 - p.ads * 0.9) * (1 + p.sprintBlend * 0.8);
    const s = Math.sin(step.phase);
    const bobX = s * 0.008 * a;
    const bobY = (Math.abs(s) - 2 / Math.PI) * 0.012 * a;
    const bobRoll = s * 0.025 * a;

    const pos = new THREE.Vector3().lerpVectors(HIP, ADS, p.ads);
    pos.x += this.sway.x + bobX;
    pos.y += this.sway.y + bobY - p.weightDip * 0.5 * (1 - p.ads * 0.7); // the rifle sags with the body's weight
    pos.z += this.kick * 0.035;

    // Reload: cant the rifle to show the magwell, so the left hand's magazine change is visible.
    const reloadDip = this.state.reloading ? 1 : 0;
    this.reloadBlend = THREE.MathUtils.damp(this.reloadBlend, reloadDip, 10, dt);
    pos.y -= this.reloadBlend * 0.03;
    pos.x -= this.reloadBlend * 0.04;

    // Sprint: carry the rifle low and canted across the body.
    const sb = p.sprintBlend;
    pos.x -= sb * 0.04;
    pos.y -= sb * 0.06;

    // Low ready: muzzle tipped toward the floor ahead, pivoting at the grip hand.
    const lb = p.lowBlend;
    if (lb > 0.001) {
      LOW_TURN.set(-lb * LOW_READY.pitch, lb * LOW_READY.yaw, lb * LOW_READY.roll);
      const swung = LOW_PIVOT.clone().applyEuler(LOW_TURN);
      pos.add(LOW_PIVOT).sub(swung);
      pos.y -= lb * LOW_READY.drop;
    }

    g.position.copy(pos);
    g.rotation.set(
      this.kick * 0.06 + this.reloadBlend * 0.12 - sb * 0.45 - lb * LOW_READY.pitch,
      this.sway.x * 2 + (1 - p.ads) * HIP_YAW + sb * 0.8 + lb * LOW_READY.yaw,
      -p.lean * 0.12 + bobRoll + this.reloadBlend * 0.55 + sb * 0.3 + lb * LOW_READY.roll,
    );

    // Free look: counter-rotate so the rifle keeps pointing at the aim point while the head turns.
    p.camera.updateMatrixWorld();
    this.rig.quaternion.copy(p.camera.quaternion).invert().multiply(p.aimQuaternion(this.recoil));
  }
  private rig = new THREE.Group();
  private reloadBlend = 0;

  private buildViewmodel(): void {
    // Origin of the gun group is the sight line, so ADS just centers it on the camera axis.
    this.vm = buildViewmodel();
    this.gun = this.vm.gun;
    this.gun.scale.setScalar(0.85);
    this.rig.add(this.gun);
    this.vmScene.add(this.rig);

    const hemi = new THREE.HemisphereLight(0xdde6ff, 0x404040, 1.6);
    this.vmScene.add(hemi);
    look.addRig(this.vmScene, hemi, 'viewmodel');
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(0.5, 1, 0.3);
    this.vmScene.add(key);
  }

  private buildFlash(): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Two crossed quads read as a star from behind the gun.
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), mat);
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.16), mat);
    flash.add(cross);
    flash.position.copy(MUZZLE).z -= 0.012;
    flash.visible = false;
    this.gun.add(flash);
    return flash;
  }

  /**
   * Reload choreography, as fractions of the reload time: the left hand leaves the handguard, pulls
   * the magazine down out of the well, brings it back up, then returns to the handguard.
   */
  private animateReload(now: number): void {
    const s = this.state;
    const p = s.reloading ? (now - this.reloadStart) / s.spec.reloadTime : 1;
    const ease = (a: number, b: number) => THREE.MathUtils.smootherstep(p, a, b);
    const reach = ease(0, 0.2) - ease(0.75, 0.95);
    const drop = (ease(0.25, 0.4) - ease(0.5, 0.7)) * 0.16;
    const hand = this.vm.leftHand;
    hand.position.copy(LEFT_RELOAD.offset).multiplyScalar(reach);
    hand.position.y -= drop;
    hand.rotation.set(LEFT_RELOAD.turn.x * reach, LEFT_RELOAD.turn.y * reach, LEFT_RELOAD.turn.z * reach);
    this.vm.magazine.position.set(0, -drop, drop * 0.3);
  }

  resize(): void {
    this.vmCamera.aspect = innerWidth / innerHeight;
    this.vmCamera.updateProjectionMatrix();
  }
}

/** Pooled bullet holes, sparks, and tracers. */
class HitFx {
  private decals: THREE.Mesh[] = [];
  private decalIdx = 0;
  private tracers: { mesh: THREE.Mesh; life: number }[] = [];
  private particles: { pos: THREE.Vector3; vel: THREE.Vector3; life: number }[] = [];
  private points: THREE.Points;
  private pointPos: Float32Array;
  private pointCol: Float32Array;

  constructor(private scene: THREE.Scene) {
    const decalGeo = new THREE.CircleGeometry(0.03, 10);
    const decalMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let i = 0; i < 150; i++) {
      const d = new THREE.Mesh(decalGeo, decalMat);
      d.visible = false;
      scene.add(d);
      this.decals.push(d);
    }

    const tracerGeo = new THREE.BoxGeometry(0.008, 0.008, 1);
    tracerGeo.translate(0, 0, 0.5); // grow from origin along +z so lookAt + scale.z works
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.tracers.push({ mesh, life: 0 });
    }

    const MAX = 240;
    this.pointPos = new Float32Array(MAX * 3).fill(-1000);
    this.pointCol = new Float32Array(MAX * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pointPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pointCol, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.05, vertexColors: true }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < MAX; i++) this.particles.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0 });
  }

  decal(at: THREE.Vector3, normal: THREE.Vector3, parent?: THREE.Object3D): void {
    const d = this.decals[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % this.decals.length;
    this.scene.attach(d); // detach from any previous parent before reuse
    d.position.copy(at).addScaledVector(normal, 0.003);
    d.lookAt(at.clone().add(normal));
    d.rotation.z = Math.random() * Math.PI;
    d.visible = true;
    parent?.attach(d);
  }

  sparks(at: THREE.Vector3, normal: THREE.Vector3, color: number): void {
    const c = new THREE.Color(color);
    let spawned = 0;
    for (const [i, p] of this.particles.entries()) {
      if (p.life > 0) continue;
      p.life = 0.25 + Math.random() * 0.15;
      p.pos.copy(at).addScaledVector(normal, 0.02);
      p.vel.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).multiplyScalar(3).addScaledVector(normal, 2.5);
      c.toArray(this.pointCol, i * 3);
      if (++spawned === 8) break;
    }
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const t = this.tracers.find((x) => x.life <= 0) ?? this.tracers[0];
    t.life = 0.05;
    t.mesh.position.copy(from);
    t.mesh.lookAt(to);
    t.mesh.scale.set(1, 1, from.distanceTo(to));
    t.mesh.visible = true;
    (t.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
  }

  update(dt: number): void {
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, t.life / 0.05) * 0.9;
      if (t.life <= 0) t.mesh.visible = false;
    }
    for (const [i, p] of this.particles.entries()) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vel.y -= 12 * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.life <= 0) p.pos.set(0, -1000, 0);
      p.pos.toArray(this.pointPos, i * 3);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
