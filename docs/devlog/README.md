# Killhouse devlog

A diary of how this game and its technology change over time: what was built, why, what was learned, and
what it looked like. The art direction is planned to move from a toon / cel-shaded hybrid toward something more
photo-realistic, so every entry records both the visuals and the stack.

## Milestones

| Tag | Date | Entry | What changed |
|---|---|---|---|
| `v0.1-greybox` | 2026-12-13 | [Greybox prototype](2026-12-13-greybox-prototype.md) | Movement, hitscan rifle, controller, a door |
| `v0.2-toon-hybrid` | 2026-12-13 | [Hybrid toon art](2026-12-13-toon-hybrid.md) | Code-drawn textures, toon lighting, ink outlines |
| `v0.3-focus-lowready` | 2026-12-15 | [Focus, head bob, low ready](2026-12-15-focus-headbob-lowready.md) | Deliberate-movement mechanics, sticky movement fix |
| `v0.4-timed-run` | 2026-12-16 | [Feel polish and timed run](2026-12-16-feel-and-timed-run.md) | Footsteps, weight, a scored course, room 2 |
| `v0.5-viewmodel` | 2026-12-16 | [Rifle and gloved hands](2026-12-16-viewmodel-hands.md) | Procedural SMG, gloved hands, reload animation |
| `v0.6-realistic-look` | 2026-12-17 | [Realistic look](2026-12-17-realistic-look.md) | PBR materials, environment light, tone mapping, procedural textures; toon behind the L key |
| `v0.8-enemy-ai` | 2026-12-17 | [Enemy AI](2026-12-17-enemy-ai.md) | Enemies that see, hear and shoot back; player health, damage arrow, KIA; first Blender model (crate) |

How the stack and art direction have changed across all of these: [STACK.md](STACK.md).

## Same view, every era

The snapshot tool shoots the same five camera spots at every milestone.

| Greybox (v0.1) | Toon hybrid (v0.2) | Timed run (v0.4) |
|---|---|---|
| ![](img/v0.1-greybox/room1-door.jpg) | ![](img/v0.2-toon-hybrid/room1-door.jpg) | ![](img/v0.4-timed-run/room1-door.jpg) |
| ![](img/v0.1-greybox/range.jpg) | ![](img/v0.2-toon-hybrid/range.jpg) | ![](img/v0.4-timed-run/range.jpg) |

## Adding a milestone

1. Merge the work to `main`, then tag it: `git tag -a v0.5-short-name -m "..." && git push origin v0.5-short-name`.
   Any era can then be played again with `git checkout <tag> && npm install && npm run dev`.
2. With the dev server running: `npm run snapshot -- v0.5-short-name` (writes `img/v0.5-short-name/*.jpg`).
3. Copy [`_template.md`](_template.md) to `YYYY-MM-DD-short-name.md` and fill it in.
4. Add a row to the milestone table above, and to [STACK.md](STACK.md) if anything in the stack or art changed.

Big decisions (switching renderer, engine, or art direction) get a **Decision** section in their entry:
the options considered, what was chosen, and why. Those are the parts most worth rereading later.
