# Killhouse

Tactical first-person training-range prototype. Three.js (rendering) + Rapier (physics, WASM) + TypeScript + Vite.

## Features
- Deliberate first-person movement: sprint, walk, slow walk, crouch, lean, free look, doors.
- Hitscan SMG with spread and bloom, recoil, reload and fire modes; a procedural rifle and gloved hands.
- A timed course through a gray-box killhouse with pop-up targets (hostile and friendly).
- Enemies that see (view cone, line of sight), hear (footsteps and gunshots fall off with distance), react after a delay and shoot back. Crouching and creeping keep you quiet; sprinting does not.
- Player health bar, a damage arrow pointing at who hit you, and a KIA card when you die (press T to reset).
- Realistic (PBR) and toon looks, switchable with L.

```sh
npm install
npm run dev        # http://localhost:5199
npm test           # unit tests: accuracy, weapon state, enemy AI, run rules
npm run build      # typecheck + production bundle
```

## Controls
| | Keyboard / mouse | PS5 controller (any standard gamepad) |
|---|---|---|
| Move | WASD | Left stick (light push = slow walk) |
| Look | Mouse | Right stick |
| Sprint | Shift (hold) | L3 click (latches until you stop pushing forward) |
| Slow walk | Alt / Option (hold) | Light stick push |
| Crouch | C | ○ |
| Lean | Q / E | L1 / R1 |
| Fire / Aim | LMB / RMB | R2 / L2 (full pull) |
| Focus (light zoom) | Z (hold) | L2 (light pull) |
| Low ready (toggle) | X | D-pad ↓ |
| Reload | R | □ |
| Fire mode (auto → semi → 3-burst) | B | D-pad ↑ |
| Free look | V or middle mouse (hold) | R3 (toggle) |
| Open/close door | F | △ |
| Timed run | Step on START, clear the course, finish on EXIT | |
| Look: realistic / toon | L | — |
| Reset / free practice (also after you die) | T | Touchpad |
| Start / pause | Click / Esc | ✕ or Options / Options |

## Reading order (how it works)
1. `src/main.ts`: renderer, lights, and the frame loop: input → player → physics step → weapon → HUD → render.
2. `src/input.ts`: action layer: keyboard/mouse and gamepad both produce the same per-frame actions (move, look, fire, sprint...).
3. `src/player.ts`: kinematic character controller (capsule), crouch by shrinking the capsule, lean with a wall check, ADS FOV.
4. `src/weapon.ts`: hitscan raycast, recoil, viewmodel (rendered in a second pass so it never clips walls), tracers/decals/sparks.
5. `src/ballistics.ts`, `src/weaponState.ts`: pure game-feel rules (spread cone, bloom, fire rate, reload). Tuning knobs live at the top of each file.
6. `src/level.ts`: gray-box level built from boxes; each box gets a matching physics collider.
7. `src/audio.ts`: synthesized gunshot, click and footstep sounds via WebAudio (no asset files yet).
8. `src/headBob.ts`: step-phase head bob, footfall detection, and the weight-dip spring (pure, tested).
9. `src/run.ts`: timed-run state machine (start pad → pop-up zones → exit), scoring and best time (pure, tested).
10. `src/viewmodel.ts`: the rifle and gloved hands, modelled in code from extruded profiles and capsules, then baked into a few merged meshes.
11. `src/look.ts`, `src/textures.ts`: the realistic/toon switch (PBR materials, environment light, tone mapping) and the code-drawn PBR textures.
12. `src/combat.ts`, `src/senses.ts`: the enemy brain (idle, alert, engaging, dead), hit chance, health, and the `AI` / `DAMAGE` tuning constants. Pure and tested; `src/main.ts` feeds them line of sight and noise each frame. `src/enemy.ts` is the placeholder enemy model.
13. `src/props.ts`: loads Blender-made `.glb` props (`public/models/crate.glb`).

Dev: `?preview` in the URL hides the start overlay (for screenshots).

## Devlog
How the game and its stack evolve, with same-angle screenshots per milestone: [docs/devlog](docs/devlog/README.md).
Capture a milestone with `npm run snapshot -- <tag>` while the dev server runs.

## License

MIT — see [LICENSE](LICENSE).
