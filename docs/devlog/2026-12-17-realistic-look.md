# 2026-12-17: From toon toward realistic (lighting, PBR, textures)

**Tag:** `v0.6-realistic-look` · **PRs:** #5 · **Time spent:** ~1 h

## What changed
- **Two looks, one key.** Press **L** to flip between *realistic* (the new default) and *toon* (the old cel look). The choice is remembered in `localStorage`, and the HUD stats line shows the current look.
- **`src/look.ts`**: the one place that knows about the look. Pure rules (what each mode means, toggle, texture scale) plus a small runtime switch that swaps materials, lights, tone mapping and outline visibility.
- **`src/textures.ts`**: realistic canvas-drawn textures (concrete, tiled floor, painted plaster, painted brick, plywood, crate, steel panel, paper target), 512 px each, each with a colour map and a bump map.
- **PBR materials** (`MeshStandardMaterial`) for the level, door, targets, rifle, gloves and sleeves, paired with their old toon materials.
- **Lighting**: environment light from three.js's built-in `RoomEnvironment`, ACES filmic tone mapping with sRGB output, exposure 0.8, the same directional sun with shadows, and a low hemisphere fill (0.15). Ink outlines are hidden in realistic mode.
- The **viewmodel** (SMG and hands) gets the same treatment in its own scene.
- `tools/snapshot.mjs` takes `LOOK=toon` so the same five spots can be shot in either look.

## Why
The toon look was a deliberate stand-in. The plan is to move toward photo-realism in steps without leaving the stack (still code-only: no Blender, no downloaded assets). This is steps 1 and 2 of that plan: lighting and materials first, because they change the picture far more than extra geometry does, then textures. Step 3 (ambient occlusion, bloom, post-processing) is left for later.

## What I learned
- **PBR ("physically based rendering")** means a material is described by what it *is*, not how it should look: a base colour, how *rough* it is (a rough surface scatters light into a dull patch, a smooth one makes a tight shine), and how *metallic* it is (metals tint their reflections and have almost no diffuse colour). The renderer then does roughly the right physics, so the same material looks right in any lighting. Toon materials are the opposite: you decide the look and the light is just a number that picks a band.
- **Environment light.** Real scenes are lit by everything around them, not only the sun. We make a tiny fake room (`RoomEnvironment`: a box with a few bright panels), bake it once into a special texture with `PMREMGenerator` (pre-filtered for different roughness levels), and set `scene.environment`. Every PBR material then picks up soft ambient light and reflections from it. `scene.environmentIntensity = 0.5` keeps it a fill and leaves the sun in charge. In a real build this would be an HDRI photo of a sky.
- **Tone mapping.** A renderer computes light as numbers that can be far above "white" (the sun is 2.4, a screen only shows 0 to 1). Without tone mapping everything above 1 is clipped to flat white. *ACES filmic* is a curve, borrowed from film, that squeezes bright values smoothly and slightly boosts contrast, so highlights roll off instead of clipping. **Exposure** (0.8) is a brightness multiplier applied before the curve, like a camera's exposure setting. Colour output must also be encoded for the screen (sRGB), or everything looks dark and muddy.
- **Colour spaces for textures.** A colour map holds colours someone *sees*, so it is sRGB and the GPU converts it. A bump or roughness map holds *numbers* (heights), so it must be left linear. Marking a data texture as sRGB subtly distorts the bumps.
- **Bump maps** fake small relief: the shader reads a greyscale picture as heights and tilts the surface's normal where it slopes, so light catches mortar lines and pits on a perfectly flat wall.
- **World-scale UVs.** UVs are texture coordinates (which part of the picture goes on which corner). If every box simply stretched one copy of the picture across each face, a 40 m wall and a 1 m crate would show the same picture at very different sizes, and the grain would smear. Instead each face's UVs are measured in *metres*, so a 2 m concrete tile covers 2 m of any surface. Each texture then says how many real metres one tile is (`metres` in `src/textures.ts`: brick 2 m, plywood 1.2 m...) and we only change the texture's `repeat`. That means texel density (picture pixels per metre) is the same on every box. This was already true of the toon textures; the new part is that each realistic texture can have its own real-world size.
- **Anisotropic filtering** keeps textures sharp on surfaces seen at a grazing angle (floors stretching into the distance). We ask for 16; the GPU clamps it.
- **Switching looks without leaking.** Textures and materials are created once and cached. Each mesh is registered with its toon material and its PBR twin, and a switch just reassigns `mesh.material`. Nothing is created or `dispose()`d on a toggle. I checked it with `renderer.info`: textures, geometries and shader programs stay constant across many toggles once both looks have been drawn once (the first time you switch to toon, the toon shaders compile; after that it is free).

## Problems and fixes
- `PCFSoftShadowMap` no longer exists in three.js 0.187 (it warns and falls back to `PCFShadowMap`), so both looks use `PCFShadowMap`, which is already filtered. The reference page ran an older three.js where the soft variant was a separate option.
- The reference page used `material.envMapIntensity`. In current three.js that only applies to a material's *own* `envMap`; for a scene-wide environment you set `scene.environmentIntensity`. Setting it per material would have silently done nothing.
- Passing `map: undefined` to a material constructor logs a warning per material; fixed by only assigning maps that exist.
- First pass of the concrete was too dark under ACES at exposure 0.8 (lane dividers facing away from the sun read as black stone). I lightened the base colours of concrete and plaster instead of raising exposure, to keep the tuned values.
- With no ambient occlusion, rooms are lit as brightly inside as outside, because the environment light doesn't know about walls. That is the main thing step 3 (or baked lighting) would fix.

## Decision (only for big choices)
- **Toon stays, behind a toggle.** Options: delete the toon look, or keep both. Kept both, since it costs little (shared registry, no extra branches in game code) and makes before/after comparison easy.
- **Outlines off in realistic mode.** The reference page offered a thin outline option; I left that out. Thin ink lines fight with PBR shading and can be added later in `look.ts` (`outlines` per mode).
- **Procedural textures, not photos.** Still no asset files. Photo-scanned CC0 sets (Poly Haven, ambientCG) with proper normal and roughness maps would look better and slot into `textures()`.

## Stack snapshot
| | |
|---|---|
| Rendering | Three.js 0.187, `MeshStandardMaterial`, `RoomEnvironment` + PMREM, ACES filmic tone mapping (exposure 0.8), directional sun with `PCFShadowMap`; toon kept as a toggle |
| Physics | Rapier 0.21 |
| Language / build | TypeScript 7, Vite 8, Vitest 5 |
| Art style | Realistic-leaning PBR with code-drawn textures (default); toon hybrid (press L) |
| Assets | Still all procedural, no model or image files |
| Audio | WebAudio synthesis |
| Tests | 25 (Vitest) |

## Screenshots
Realistic (default):

| Spawn | Range | Room 1 door | Overwatch | Room 2 |
|---|---|---|---|---|
| ![](img/v0.6-realistic-look/spawn.jpg) | ![](img/v0.6-realistic-look/range.jpg) | ![](img/v0.6-realistic-look/room1-door.jpg) | ![](img/v0.6-realistic-look/overwatch.jpg) | ![](img/v0.6-realistic-look/room2.jpg) |

Toon (press L), same spots:

| Spawn | Range | Room 1 door | Overwatch | Room 2 |
|---|---|---|---|---|
| ![](img/v0.6-realistic-look-toon/spawn.jpg) | ![](img/v0.6-realistic-look-toon/range.jpg) | ![](img/v0.6-realistic-look-toon/room1-door.jpg) | ![](img/v0.6-realistic-look-toon/overwatch.jpg) | ![](img/v0.6-realistic-look-toon/room2.jpg) |

## Next
- Step 3: ambient occlusion (GTAO) and bloom/vignette, or baked lighting.
- Photo-scanned PBR texture sets (normal and roughness maps) in place of the drawn ones.
- Shadow quality: a tighter, cascaded sun shadow, and real interior light.
