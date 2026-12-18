# Stack and art direction over time

One row per era. Add a row whenever a library, tool, asset source, or the art direction changes, with the reason.

| Era | Date | Rendering | Physics | Language / build | Art style | Assets | Audio | Why it changed |
|---|---|---|---|---|---|---|---|---|
| v0.1 greybox | 2026-12-13 | Three.js 0.187 (WebGL), flat-colour `MeshToonMaterial`, PCF shadows | Rapier 0.21 (Rust compiled to WASM), kinematic character controller | TypeScript 7, Vite 8, Vitest 5 | Cel-shaded greybox: flat colours, no textures or outlines | Boxes made in code | Synthesized with WebAudio | Starting point: web stack the developer already knows; mechanics first |
| v0.2 toon hybrid | 2026-12-13 | Toon materials with textures and a 3-band light ramp, inverted-hull ink outlines | same | same | Hybrid: toon lighting over textures with ink outlines | Textures drawn on `<canvas>` at load (no image files) | same | A distinct non-realistic look that is cheap to render and needs no art assets yet |
| v0.3 focus / low ready | 2026-12-15 | same | same | same | same | same | same | Mechanics only |
| v0.4 timed run | 2026-12-16 | same, plus canvas-drawn floor signs | same | same | same | same | + footsteps, landing, beeps | Gameplay loop (scored run); feel polish |
| v0.5 viewmodel | 2026-12-16 | same; viewmodel baked to merged meshes, normal-pushed outline shader | same | same | same, first detailed hero asset | Rifle and hands modelled in code (extruded profiles, capsules) | same | The always-on-screen gun set the impression of the whole game |
| v0.6 realistic look | 2026-12-17 | `MeshStandardMaterial` (PBR), `RoomEnvironment` + PMREM environment light, ACES filmic tone mapping, sun shadows; toon kept behind a toggle (L) | same | same | Realistic-leaning PBR by default, toon hybrid optional | Higher-resolution (512 px) canvas colour + bump maps, still no image files | same | First steps toward photo-realism without leaving the stack: lighting and materials change the picture more than geometry does |
| v0.8 enemy AI | 2026-12-17 | same | same, plus enemy line-of-sight raycasts | same, plus `GLTFLoader` | same; box placeholder enemies | First model file: `public/models/crate.glb` made in Blender (via the Blender MCP server); materials still come from the game's own toon/PBR sets | + enemy shots, near-miss cracks, hurt sound | Gameplay: hostiles that see, hear and shoot back; the crate was the first test of the Blender-to-`.glb` pipeline |

## Planned direction

- **Next art step:** a rigged Blender enemy model, then real low-poly gun and gloved arms (`.glb` via `GLTFLoader`, made or sourced in Blender),
  a viewmodel FOV, and a screen-space outline pass.
- **Done in v0.6:** PBR materials, environment light and tone mapping. **Still to do:** a real HDRI,
  lightmaps baked in Blender, SSAO and SMAA, or move engines (Unreal 5 / Unity HDRP / Godot) if the goal
  becomes full modern realism. Record that decision in a devlog entry when it is made.
