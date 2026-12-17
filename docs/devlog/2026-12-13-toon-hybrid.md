# 2026-12-13: Hybrid toon art style

**Tag:** `v0.2-toon-hybrid` · **PR:** #1 (initial import to GitHub) · **Commit:** `5d628dd`

## What changed
- Surfaces got textures (brick, concrete, tile, wood, crate, metal, plaster), drawn in code on a `<canvas>` at load,
  so there are still no image files.
- Toon lighting with a three-band light ramp (shadow, mid, lit) over those textures.
- Ink outlines on everything using the "inverted hull" trick: a slightly larger copy of each box that only draws its
  back faces in near-black, so it shows as a rim around the silhouette.
- Texture coordinates scaled by real size, so a brick is the same size on every wall.
- The code moved to GitHub (`areeves9/killhouse`, public), with a feature branch, PR, then merge workflow.

## Why
Greybox was readable but lifeless. An art-style comparison weighed flat greybox, full cel-shading, low-poly with
photo textures (the 1998 Rainbow Six look), and a hybrid. The hybrid was chosen in two steps:
step 1 (this entry) is textured toon surfaces with outlines; step 2 is real models plus a screen-space outline pass.

## Decision
- **Options:** stay greybox; full cel-shading; 1998-style low-poly with photo textures; hybrid.
- **Chosen:** hybrid. It looks distinct, is cheap to render, and needs no asset pipeline yet.
- **Revisit when:** real models arrive (step 2), and later when moving toward photo-realism.

## What I learned
- **Inverted-hull outlines** versus a **screen-space outline pass** (a post-process that finds edges in the depth and
  normal buffers). The hull is simple, but it only outlines silhouettes (not creases inside a shape) and adds a second draw per mesh.
- **Procedural textures:** seeded random drawing makes the same texture every load, with nothing to download.

## Problems and fixes
- Getting the first push to GitHub took a fresh repo: a safety hook blocks pushes straight to `main`, so the code
  went in through a feature branch and PR #1.

## Stack snapshot
| | |
|---|---|
| Rendering | Three.js `MeshToonMaterial` + gradient map, inverted-hull outlines |
| Physics | Rapier 0.21 (WASM) |
| Language / build | TypeScript 7, Vite 8 |
| Art style | Hybrid: textures under toon lighting, ink outlines |
| Assets | Textures drawn on canvas at load |
| Audio | Synthesized with WebAudio |
| Tests | Vitest: ballistics, weapon state, texture UVs |

## Screenshots
| Spawn | Range | Room 1 door | Overwatch | Room 2 (not built yet) |
|---|---|---|---|---|
| ![](img/v0.2-toon-hybrid/spawn.jpg) | ![](img/v0.2-toon-hybrid/range.jpg) | ![](img/v0.2-toon-hybrid/room1-door.jpg) | ![](img/v0.2-toon-hybrid/overwatch.jpg) | ![](img/v0.2-toon-hybrid/room2.jpg) |
