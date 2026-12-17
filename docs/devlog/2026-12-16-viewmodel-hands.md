# 2026-12-16: A real-looking rifle and gloved hands

**Tag:** `v0.5-viewmodel` · **PRs:** #4 · **Time spent:** ~2 h

## What changed
- The box rifle is replaced by a compact 9 mm SMG modelled in code (`src/viewmodel.ts`): round-topped receiver, cocking tube and handle, ring rear sight and hooded front post, slim ribbed handguard, three-lug muzzle, raked polymer grip, trigger guard, curved 30-round magazine, fixed stock with butt pad.
- Gloved hands and sleeves: the right hand wraps the grip with the index finger along the trigger guard, the left hand holds the handguard in a C-grip. The gloves are olive and the knuckle pads darker.
- Reload choreography: the rifle cants to show the magwell, the left hand drops the magazine out of the well, brings it back up and returns to the handguard.
- Viewmodel framing: a separate 54° FOV for the gun, and at the hip the muzzle turns slightly inward so the rifle's side and the support hand show. The stock is short with a low comb so it stays out of the sight picture.
- Outlines for curved parts: the ink hull is pushed out along welded, smoothed normals in the vertex shader, not scaled per axis, which only works for boxes.

## Why
The gun was seven boxes with no hands. It's the thing on screen 100% of the time, so it sets the impression of the whole game.

## What I learned
- **Modelling without Blender:** a side-profile polygon extruded across the gun's width (`ExtrudeGeometry` with bevels) gets most of a rifle; cylinders, tori and rounded boxes do the rest. Holes in a shape give you a trigger guard.
- **Fingers are capsules on an ellipse:** each finger is three capsules stepped around the grip's cross-section by arc length. The round caps make the knuckles.
- **Baking for draw calls:** parts are authored as a normal scene graph, then merged into one mesh per material plus one outline mesh. About 60 parts become 20 draw calls and about 22k triangles.
- **Why outlines crack:** a box has 24 vertices with split normals. Pushing them outward tears the hull open at each edge. Welding coincident vertices first (`mergeVertices`, after stripping normals and UVs) gives one averaged normal per corner. There's a unit test for this.
- **Viewmodel framing is its own problem:** a gun aimed exactly at the crosshair is seen end-on and reads as a dark stick. The detail only shows once you turn it a few degrees.

## Problems and fixes
- At first the magazine curved upward into the receiver, from a sign error in the arc. Fixed by using positive radii around a centre ahead of the gun.
- When aiming, the butt filled the bottom of the screen, so the stock was shortened and its comb lowered.
- The old reload dipped the rifle off screen, hiding the new hand animation. It now cants and lifts slightly instead.

## Stack snapshot
| | |
|---|---|
| Rendering | Three.js 0.187, toon materials; viewmodel in its own pass with a 54° FOV |
| Physics | Rapier 0.21 |
| Language / build | TypeScript 7, Vite 8, Vitest 5 |
| Art style | Toon hybrid; first detailed hero asset |
| Assets | All procedural, still no model files |
| Audio | WebAudio synthesis |
| Tests | 19 (Vitest) |

## Screenshots
| Hip | Aiming | Side (debug camera) |
|---|---|---|
| ![](img/v0.5-viewmodel/viewmodel-hip.jpg) | ![](img/v0.5-viewmodel/viewmodel-ads.jpg) | ![](img/v0.5-viewmodel/viewmodel-side.jpg) |

| Spawn | Range | Room 1 door | Overwatch | Room 2 |
|---|---|---|---|---|
| ![](img/v0.5-viewmodel/spawn.jpg) | ![](img/v0.5-viewmodel/range.jpg) | ![](img/v0.5-viewmodel/room1-door.jpg) | ![](img/v0.5-viewmodel/overwatch.jpg) | ![](img/v0.5-viewmodel/room2.jpg) |

## Next
- Shell casings out of the ejection port, and a bolt that moves on each shot.
- A proper `.glb` model from Blender, to compare against the procedural one.
- Enemy AI.
