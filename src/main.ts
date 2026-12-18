import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Input } from './input';
import { Sfx } from './audio';
import { buildLevel, enemyTally, type Door } from './level';
import { Player } from './player';
import { Weapon } from './weapon';
import { LOOK_KEY, look } from './look';
import { Hud } from './hud';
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
player.onStep = (loudness, side) => sfx.footstep(loudness, side);
player.onLand = (impact) => sfx.land(impact);

// --- Timed run ---
const run = new RunTracker(level.course);
const runState = { result: null as RunScore | null, newBest: false, best: loadBest(localStorage) };
let runStartShots = { fired: 0, hits: 0 };
const courseTargets = () => [...level.targets.values()].filter((t) => t.zone);
function onRunEvents(events: ReturnType<RunTracker['update']>): void {
  for (const e of events) {
    switch (e.type) {
      case 'ready':
        level.lowerCourse();
        weapon.state.refill();
        runState.result = null;
        break;
      case 'start':
        runStartShots = { fired: weapon.stats.fired, hits: weapon.stats.hostileHits + weapon.stats.friendlyHits };
        sfx.beep(880, 0.18);
        break;
      case 'zone':
        level.popZone(e.id);
        break;
      case 'finish': {
        const ts = courseTargets();
        const st = weapon.stats;
        const tally = enemyTally(level.enemies);
        const paperHostiles = ts.filter((t) => !t.friendly);
        runState.result = scoreRun({
          time: e.time,
          hostiles: tally.hostiles + paperHostiles.length,
          hostilesDown: tally.hostilesDown + paperHostiles.filter((t) => t.hit).length,
          friendliesHit: ts.filter((t) => t.friendly && t.hit).length,
          shots: st.fired - runStartShots.fired,
          shotsOnTarget: st.hostileHits + st.friendlyHits - runStartShots.hits,
        });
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
  }

  player.update(dt, input, !weapon.state.reloading, weapon.recoil);
  world.timestep = Math.max(dt, 1 / 240);
  world.step();
  weapon.update(dt, now, input);
  const feet = player.body.translation();
  onRunEvents(run.update(input.active ? dt : 0, feet.x, feet.z));
  const door = doorInReach();
  if (door && input.pressed('interact')) {
    const p = player.body.translation();
    level.toggleDoor(door, new THREE.Vector3(p.x, p.y, p.z));
    sfx.click(500, 0.3);
  }
  if (level.update(dt) > 0) sfx.popUp();
  hud.update(dt, player, weapon, level, input, door);
  hud.updateRun(run, runState, courseTargets(), input);

  renderer.clear();
  renderer.render(scene, player.camera);
  renderer.clearDepth();
  renderer.render(weapon.vmScene, weapon.vmCamera);
});

// Handy for poking at things from the browser console.
Object.assign(window, { game: { look, scene, world, player, weapon, level, renderer, input, run, runState } });
