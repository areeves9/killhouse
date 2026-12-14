# Killhouse

Tactical first-person training-range prototype. Three.js (rendering) + Rapier (physics, WASM) + TypeScript + Vite.

```sh
npm install
npm run dev        # http://localhost:5199
npm test           # unit tests for accuracy + weapon state
npm run build      # typecheck + production bundle
```

## Controls
WASD move · Shift walk · C crouch · Q/E lean · LMB fire · RMB aim · R reload · B fire mode · T reset range · Esc pause

## Reading order (how it works)
1. `src/main.ts`: renderer, lights, and the frame loop: input → player → physics step → weapon → HUD → render.
2. `src/input.ts`: polled input + pointer lock.
3. `src/player.ts`: kinematic character controller (capsule), crouch by shrinking the capsule, lean with a wall check, ADS FOV.
4. `src/weapon.ts`: hitscan raycast, recoil, viewmodel (rendered in a second pass so it never clips walls), tracers/decals/sparks.
5. `src/ballistics.ts`, `src/weaponState.ts`: pure game-feel rules (spread cone, bloom, fire rate, reload). Tuning knobs live at the top of each file.
6. `src/level.ts`: gray-box level built from boxes; each box gets a matching physics collider.
7. `src/audio.ts`: synthesized gunshot/click sounds via WebAudio (no asset files yet).

Dev: `?preview` in the URL hides the start overlay (for screenshots).
