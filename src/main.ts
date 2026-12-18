import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Input } from './input';
import { Sfx } from './audio';
import { buildLevel, enemyTally, type Door, type Target } from './level';
import { Player } from './player';
import { Weapon } from './weapon';
import { LOOK_KEY, look } from './look';
import { Hud } from './hud';
import { DAMAGE, EnemyBrain, Health, enemyHitChance, type Senses } from './combat';
import { HEARING, angleToPlayer, noiseAt, wrapAngle, yawTo } from './senses';
import { RunTracker, loadBest, saveIfBest, scoreRun, type RunScore } from './run';

await RAPIER.init();

// --- Renderer ---
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false; // we render the world, then the viewmodel on top
document.getElementById('app')!.appendChild(renderer.domElement);

// --- Scene ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb4c4);
scene.fog = new THREE.Fog(0x9fb4c4, 40, 120);
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x5a5348, 1.2);
scene.add(hemi);
look.init(renderer, localStorage.getItem(LOOK_KEY));
look.addRig(scene, hemi, 'world');
const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
sun.position.set(-18, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 90 });
sun.shadow.bias = -0.001;
sun.shadow.normalBias = 0.08;
scene.add(sun);

// --- Physics + game objects ---
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
const level = buildLevel(scene, world);
const input = new Input(renderer.domElement);
const sfx = new Sfx();
const player = new Player(world, level.spawn);
const weapon = new Weapon(world, scene, player, level, sfx);
const hud = new Hud();
player.onStep = (loudness, side) => {
  sfx.footstep(loudness, side);
  const p = player.body.translation();
  addNoise(p.x, p.z, loudness, HEARING.stepRadius);
};
player.onLand = (impact) => sfx.land(impact);

// --- Timed run ---
const run = new RunTracker(level.course);
const runState = { result: null as RunScore | null, newBest: false, best: loadBest(localStorage) };
let runStartShots = { fired: 0, hits: 0 };
const courseTargets = () => [...level.targets.values()].filter((t) => t.zone);

// --- Enemy AI: one brain per course enemy, asleep until its zone pops during a run ---
const playerHealth = new Health(DAMAGE.playerHp);
hud.updateHealth(playerHealth);
const brains = level.enemies.map(() => new EnemyBrain());
const lastHp = level.enemies.map(() => DAMAGE.enemyHp);
const homeYaw = level.enemies.map((ce) => ce.enemy.root.rotation.y);
/** Radians per second an alerted enemy turns toward the player. */
const TURN_RATE = 6;
/** Seconds a noise stays audible to enemies. */
const NOISE_TTL = 0.3;
/** Hit-chance and sound cutoffs, metres. */
const CRACK_RANGE = 40;
const TRACER_SEC = 0.08;

const noises = Array.from({ length: 8 }, () => ({ x: 0, z: 0, loudness: 0, radius: 1, ttl: 0 }));
let noiseNext = 0;
function addNoise(x: number, z: number, loudness: number, radius: number): void {
  Object.assign(noises[noiseNext], { x, z, loudness, radius, ttl: NOISE_TTL });
  noiseNext = (noiseNext + 1) % noises.length;
}

// Short-lived tracer lines from a pool, so firing never allocates.
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffd27a, fog: false });
const tracers = Array.from({ length: 6 }, () => {
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), tracerMat);
  line.visible = false;
  line.frustumCulled = false;
  line.raycast = () => {};
  scene.add(line);
  return { line, ttl: 0 };
});
let tracerNext = 0;
function spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
  const t = tracers[tracerNext];
  tracerNext = (tracerNext + 1) % tracers.length;
  const pos = t.line.geometry.getAttribute('position') as THREE.BufferAttribute;
  pos.setXYZ(0, from.x, from.y, from.z);
  pos.setXYZ(1, to.x, to.y, to.z);
  pos.needsUpdate = true;
  t.line.visible = true;
  t.ttl = TRACER_SEC;
}

// Paper-target stand-ins so the HUD's "hostiles x/y" counts course enemies too.
const enemyGhosts = level.enemies.map(() => ({ friendly: false, hit: false }) as unknown as Target);
function hudTargets(): Target[] {
  level.enemies.forEach((ce, i) => (enemyGhosts[i].hit = ce.dead));
  return [...courseTargets(), ...enemyGhosts];
}

/** Back to a fresh fight: full health, brains asleep, enemies standing at their posts. */
function resetEnemyAi(): void {
  playerHealth.reset();
  hud.updateHealth(playerHealth);
  level.enemies.forEach((ce, i) => {
    brains[i].reset();
    lastHp[i] = DAMAGE.enemyHp;
    ce.hp = DAMAGE.enemyHp;
    ce.dead = false;
    ce.enemy.setPose('idle');
    ce.enemy.setYaw(homeYaw[i]);
  });
  for (const n of noises) n.ttl = 0;
}

function runTally(time: number, dead: boolean) {
  const ts = courseTargets();
  const st = weapon.stats;
  const tally = enemyTally(level.enemies);
  const paperHostiles = ts.filter((t) => !t.friendly);
  return {
    time,
    hostiles: tally.hostiles + paperHostiles.length,
    hostilesDown: tally.hostilesDown + paperHostiles.filter((t) => t.hit).length,
    friendliesHit: ts.filter((t) => t.friendly && t.hit).length,
    shots: st.fired - runStartShots.fired,
    shotsOnTarget: st.hostileHits + st.friendlyHits - runStartShots.hits,
    dead,
  };
}
function onRunEvents(events: ReturnType<RunTracker['update']>): void {
  for (const e of events) {
    switch (e.type) {
      case 'ready':
        level.lowerCourse();
        resetEnemyAi();
        weapon.state.refill();
        runState.result = null;
        break;
      case 'start':
        runStartShots = { fired: weapon.stats.fired, hits: weapon.stats.hostileHits + weapon.stats.friendlyHits };
        sfx.beep(880, 0.18);
        break;
      case 'zone':
        level.popZone(e.id);
        level.enemies.forEach((ce, i) => {
          if (ce.zone === e.id) brains[i].wake();
        });
        break;
      case 'dead':
        // A dead run is never saved as a best (its total is Infinity).
        runState.result = scoreRun(runTally(run.time, true));
        runState.newBest = false;
        sfx.beep(180, 0.5);
        break;
      case 'finish': {
        runState.result = scoreRun(runTally(e.time, false));
        runState.newBest = saveIfBest(localStorage, runState.result.total);
        runState.best = loadBest(localStorage);
        sfx.beep(660, 0.14);
        sfx.beep(990, 0.3, 0.14);
        break;
      }
    }
  }
}
// Colliders created above only become queryable after the first step.
world.step();

// --- Enemy AI per frame ---
const senses: Senses = { los: false, angleToPlayer: 0, distance: 0, noise: 0, playerStance: 'standing', playerSpeed: 0 };
const losRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
let ownHead: RAPIER.Collider | null = null;
let ownTorso: RAPIER.Collider | null = null;
const notOwn = (c: RAPIER.Collider) => c !== ownHead && c !== ownTorso;
const camDir = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const missPoint = new THREE.Vector3();

/** Angle of a floor point from the player's view: 0 ahead, positive to the right. */
function angleFromView(x: number, z: number): number {
  player.camera.getWorldDirection(camDir);
  const dx = x - player.camera.position.x;
  const dz = z - player.camera.position.z;
  return Math.atan2(dx * -camDir.z + dz * camDir.x, dx * camDir.x + dz * camDir.z);
}

function updateEnemies(dt: number, fighting: boolean): void {
  for (const t of tracers) {
    if (t.ttl > 0 && (t.ttl -= dt) <= 0) t.line.visible = false;
  }
  for (const n of noises) n.ttl -= dt;
  const cam = player.camera.position;
  for (let i = 0; i < level.enemies.length; i++) {
    const ce = level.enemies[i];
    const brain = brains[i];
    // A shot enemy alerts: carry the player's damage over to its brain.
    const hurt = ce.hp < lastHp[i];
    if (hurt && !brain.asleep) brain.damage(lastHp[i] - ce.hp);
    lastHp[i] = ce.hp;
    if (ce.dead && brain.state !== 'dead') brain.damage(Infinity);

    if (!fighting || !ce.active || ce.dead || brain.asleep || playerHealth.hp <= 0) continue;
    const enemy = ce.enemy;
    const pos = enemy.root.position;
    const eye = enemy.eye();
    const dx = cam.x - eye.x;
    const dy = cam.y - eye.y;
    const dz = cam.z - eye.z;
    const dist = Math.hypot(dx, dy, dz);

    // Line of sight: nothing but the enemy itself (and the player) between eye and camera.
    ownHead = enemy.head;
    ownTorso = enemy.torso;
    losRay.origin = eye;
    losRay.dir = { x: dx / dist, y: dy / dist, z: dz / dist };
    const blocked = world.castRay(losRay, dist, true, undefined, undefined, player.collider, undefined, notOwn);
    senses.los = blocked === null;
    senses.angleToPlayer = angleToPlayer(pos, enemy.root.rotation.y, cam);
    senses.distance = dist;
    let noise = hurt ? 1 : 0;
    for (const n of noises) {
      if (n.ttl > 0) noise = Math.max(noise, noiseAt(n.loudness, Math.hypot(n.x - pos.x, n.z - pos.z), n.radius));
    }
    senses.noise = noise;
    senses.playerStance = player.stance;
    senses.playerSpeed = player.speed;

    const action = brain.update(dt, senses, Math.random);
    if (action.turnTo) {
      enemy.setPose('aim');
      const cur = enemy.root.rotation.y;
      const diff = wrapAngle(yawTo(pos, cam) - cur);
      const step = Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, diff));
      if (step !== 0) enemy.setYaw(cur + step);
    }
    if (!action.fire) continue;

    enemy.muzzleFlash();
    const hit = Math.random() < enemyHitChance(senses);
    aimPoint.set(cam.x, cam.y - 0.25, cam.z);
    if (hit) {
      spawnTracer(enemy.muzzle(), aimPoint);
    } else {
      // Sail past the player's shoulder, a metre or so off.
      const side = Math.random() < 0.5 ? -1 : 1;
      missPoint.set(aimPoint.x - (dz / dist) * side * (0.6 + Math.random() * 0.8), aimPoint.y + (Math.random() - 0.5) * 0.8, aimPoint.z + (dx / dist) * side * (0.6 + Math.random() * 0.8));
      missPoint.sub(eye).multiplyScalar(1.5).add(eye);
      spawnTracer(enemy.muzzle(), missPoint);
    }
    const angle = angleFromView(pos.x, pos.z);
    sfx.enemyShot(Math.sin(angle), dist);
    if (hit) {
      const died = playerHealth.hit(DAMAGE.enemyShot);
      hud.updateHealth(playerHealth);
      hud.damage(angle);
      sfx.hurt();
      if (died) {
        onRunEvents(run.fail());
        return;
      }
    } else if (dist < CRACK_RANGE) {
      sfx.crack();
    }
  }
}

// --- Pause overlay ---
const overlay = document.getElementById('overlay')!;
overlay.addEventListener('click', () => {
  sfx.init();
  input.lock();
});
// Dev-only: ?preview hides the overlay so headless screenshots show the scene.
const preview = import.meta.env.DEV && new URLSearchParams(location.search).has('preview');

/** The door under the crosshair within arm's reach, if any. */
const INTERACT_RANGE = 2.2;
function doorInReach(): Door | undefined {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(player.camera.quaternion);
  const hit = world.castRay(new RAPIER.Ray(player.camera.position, dir), INTERACT_RANGE, true, undefined, undefined, player.collider);
  return hit ? level.doors.get(hit.collider.handle) : undefined;
}

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  player.resize();
  weapon.resize();
});

// --- Main loop ---
let seenFired = weapon.stats.fired;
const timer = new THREE.Timer();
renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 1 / 20); // clamp so a hitch can't tunnel us through walls
  const now = timer.getElapsed();

  input.poll(dt);
  overlay.classList.toggle('hidden', input.active || preview);
  if (input.pressed('start')) sfx.init();

  if (input.pressed('look')) look.toggle();
  if (input.pressed('reset')) {
    run.abort();
    runState.result = null;
    level.resetTargets();
    weapon.state.refill();
    Object.assign(weapon.stats, { fired: 0, hostileHits: 0, friendlyHits: 0 });
    seenFired = 0;
    resetEnemyAi();
  }

  // Dead: the player stays put and can't shoot until reset.
  const alive = playerHealth.hp > 0;
  if (alive) player.update(dt, input, !weapon.state.reloading, weapon.recoil);
  world.timestep = Math.max(dt, 1 / 240);
  world.step();
  if (alive) weapon.update(dt, now, input);
  if (weapon.stats.fired > seenFired) {
    const p = player.body.translation();
    addNoise(p.x, p.z, HEARING.shotLoudness, HEARING.shotRadius);
  }
  seenFired = weapon.stats.fired;
  const feet = player.body.translation();
  if (alive) onRunEvents(run.update(input.active ? dt : 0, feet.x, feet.z));
  updateEnemies(input.active ? dt : 0, run.phase === 'running');
  const door = alive ? doorInReach() : undefined;
  if (door && input.pressed('interact')) {
    const p = player.body.translation();
    level.toggleDoor(door, new THREE.Vector3(p.x, p.y, p.z));
    sfx.click(500, 0.3);
  }
  if (level.update(dt) > 0) sfx.popUp();
  hud.update(dt, player, weapon, level, input, door);
  hud.updateRun(run, runState, hudTargets(), input);

  renderer.clear();
  renderer.render(scene, player.camera);
  renderer.clearDepth();
  renderer.render(weapon.vmScene, weapon.vmCamera);
});

// Handy for poking at things from the browser console.
Object.assign(window, { game: { look, scene, world, player, weapon, level, renderer, input, run, runState, playerHealth, brains } });
