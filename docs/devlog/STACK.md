# Stack and art direction over time

One row per era. Add a row whenever a library, tool, asset source, or the art direction changes, with the reason.

| Era | Date | Rendering | Physics | Language / build | Art style | Assets | Audio | Why it changed |
|---|---|---|---|---|---|---|---|---|
| v0.1 greybox | 2026-12-13 | Three.js 0.187 (WebGL), flat-colour `MeshToonMaterial`, PCF shadows | Rapier 0.21 (Rust compiled to WASM), kinematic character controller | TypeScript 7, Vite 8, Vitest 5 | Cel-shaded greybox: flat colours, no textures or outlines | Boxes made in code | Synthesized with WebAudio | Starting point: web stack the developer already knows; mechanics first |
| v0.2 toon hybrid | 2026-12-13 | Toon materials with textures and a 3-band light ramp, inverted-hull ink outlines | same | same | Hybrid: toon lighting over textures with ink outlines | Textures drawn on `<canvas>` at load (no image files) | same | A distinct non-realistic look that is cheap to render and needs no art assets yet |
| v0.3 focus / low ready | 2026-12-15 | same | same | same | same | same | same | Mechanics only |
| v0.4 timed run | 2026-12-16 | same, plus canvas-drawn floor signs | same | same | same | same | + footsteps, landing, beeps | Gameplay loop (scored run); feel polish |
| v0.5 viewmodel | 2026-12-16 | same; viewmodel baked to merged meshes, normal-pushed outline shader | same | same | same, first detailed hero asset | Rifle and hands modelled in code (extruded profiles, capsules) | same | The always-on-screen gun set the impression of the whole game |

## Planned direction

- **Next art step:** real low-poly gun and gloved arms (`.glb` via `GLTFLoader`, made or sourced in Blender),
  a viewmodel FOV, and a screen-space outline pass.
- **Later:** toward photo-realism. Stay in Three.js with PBR materials (`MeshStandardMaterial`), HDRI lighting,
  lightmaps baked in Blender, SSAO, tone mapping and SMAA, or move engines (Unreal 5 / Unity HDRP / Godot) if the goal
  becomes full modern realism. Record that decision in a devlog entry when it is made.
