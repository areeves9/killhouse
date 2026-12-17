# 2026-12-13: Greybox prototype

**Tag:** `v0.1-greybox` · **Commits:** `50d128c`, `f735749` (pre-GitHub history, imported in PR #1)

## What changed
- First-person controller: a capsule moved by Rapier's kinematic character controller, with walking, crouching (shrinks
  the capsule, with a headroom check) and leaning (a ray stops you leaning through walls).
- Hitscan rifle: a ray cast per shot inside a spread cone; recoil, bloom, fire rate, magazine and reload.
- The rifle is drawn in a second render pass, so it never clips through walls.
- Sprint, slow walk, semi/auto/burst fire, free look, PS5 controller support, a hinged door.
- A training facility built from boxes: firing range, pillars, crates, crawl tunnel, stairs to a platform, one room.

## Why
The goal was a proof of concept in the spirit of Rainbow Six (1998): a training level with solid mechanics,
non-realistic graphics, and good performance. Mechanics came first, built on web tech the developer already knows.

## What I learned
- **WASM:** Rapier is a physics engine written in Rust and compiled to WebAssembly, so it runs near native speed in the browser.
- **Kinematic character controllers:** the player isn't pushed around by physics. Each frame we ask "I want to move
  this far, where can I actually go?" and the controller slides along walls and climbs steps.
- How Rainbow Six (1998) built its graphics: low-poly models with photo textures, baked lighting, small levels.
- Keeping game rules (spread, fire rate) in pure modules makes them unit-testable without a browser.

## Problems and fixes
- Doors: a kinematic body at the hinge makes the collider swing with the mesh, and the player collides with it.

## Stack snapshot
| | |
|---|---|
| Rendering | Three.js 0.187 (WebGL), flat-colour toon materials, PCF shadows |
| Physics | Rapier 0.21 (WASM) |
| Language / build | TypeScript 7, Vite 8 |
| Art style | Cel-shaded greybox |
| Assets | None; everything is boxes made in code |
| Audio | Synthesized with WebAudio |
| Tests | Vitest: ballistics, weapon state |

## Screenshots
| Spawn | Range | Room 1 door | Overwatch | Room 2 (not built yet) |
|---|---|---|---|---|
| ![](img/v0.1-greybox/spawn.jpg) | ![](img/v0.1-greybox/range.jpg) | ![](img/v0.1-greybox/room1-door.jpg) | ![](img/v0.1-greybox/overwatch.jpg) | ![](img/v0.1-greybox/room2.jpg) |
