import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Input } from './input';
import { Sfx } from './audio';
import { buildLevel } from './level';
import { Player } from './player';
import { Weapon } from './weapon';
import { Hud } from './hud';

await RAPIER.init();

// --- Renderer ---
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false; // we render the world, then the viewmodel on top
document.getElementById('app')!.appendChild(renderer.domElement);

// --- Scene ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb4c4);
scene.fog = new THREE.Fog(0x9fb4c4, 40, 120);
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x5a5348, 1.2));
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
// Colliders created above only become queryable after the first step.
world.step();

// --- Pause overlay ---
const overlay = document.getElementById('overlay')!;
overlay.addEventListener('click', () => {
  sfx.init();
  input.lock();
});
document.addEventListener('pointerlockchange', () => overlay.classList.toggle('hidden', input.locked));
// Dev-only: ?preview hides the overlay so headless screenshots show the scene.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('preview')) overlay.classList.add('hidden');

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  player.resize();
  weapon.resize();
});

// --- Main loop ---
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20); // clamp so a hitch can't tunnel us through walls
  const now = clock.elapsedTime;

  if (input.wasPressed('KeyT')) {
    level.resetTargets();
    weapon.state.refill();
    Object.assign(weapon.stats, { fired: 0, hostileHits: 0, friendlyHits: 0 });
  }

  player.update(dt, input, !weapon.state.reloading, weapon.recoil);
  world.timestep = Math.max(dt, 1 / 240);
  world.step();
  weapon.update(dt, now, input);
  level.update(dt);
  hud.update(dt, player, weapon, level);

  renderer.clear();
  renderer.render(scene, player.camera);
  renderer.clearDepth();
  renderer.render(weapon.vmScene, weapon.vmCamera);

  input.endFrame();
});

// Handy for poking at things from the browser console.
Object.assign(window, { game: { scene, world, player, weapon, level, renderer } });
