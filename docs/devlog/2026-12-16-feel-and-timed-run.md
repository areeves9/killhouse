# 2026-12-16: Feel polish and the timed run

**Tag:** `v0.4-timed-run` · **PR:** #3

## What changed
**Feel**
- **Footsteps:** a synthesized sound on each head-bob footfall, louder when sprinting, quieter when slow or
  crouched, panned slightly toward the foot that lands.
- **Rifle bob:** now driven by the same step phase as the head, instead of its own timer.
- **Weight:** a spring the camera sags on. Stopping and landing kick it, then it settles. Landing also nods the
  head and plays a heavier double step.

**Timed run (the first real game loop)**
- A green START pad arms a run, leaving it starts the clock, and an orange EXIT pad stops it.
- Course targets lie flat and pop up one after another as you walk into each of six zones.
- Score = time + 5 s per missed hostile + 10 s per friendly hit + 0.5 s per wasted shot.
- Best time is saved in the browser, and a results card shows the breakdown.
- Room 2: a new room with a door and a partition, so it's cleared in two halves.
- `tools/snapshot.mjs` and this devlog.

## Why
The mechanics felt good, but there was nothing to accomplish. A scored run gives every mechanic a purpose and a way
to judge it: if something doesn't help your time, it needs work. Polish came first so the runs feel right.

## What I learned
- **Damped springs** (position, velocity, stiffness, damping) are the standard way to give a camera weight: kick the
  velocity and it eases back without wobbling.
- **Footfall detection:** a step happens whenever the phase crosses a multiple of π, however the frames split it.
- Separating the run logic (`run.ts`) from rendering made the start, zone, finish and scoring rules easy to test.

## Problems and fixes
- **Never-seen targets were scored as shot.** Course targets start lying down, and the first scoring counted
  "down" as "hit". So a friendly in a zone you skipped counted as a friendly hit. A headless test caught it.
  Fix: an explicit `hit` flag set only by the weapon.

## Stack snapshot
No library changes. New sounds in `audio.ts` (footsteps, landing, beeps, target pop). New pure module `run.ts`.
18 unit tests.

## Screenshots
| Spawn | Range | Room 1 door | Overwatch | Room 2 |
|---|---|---|---|---|
| ![](img/v0.4-timed-run/spawn.jpg) | ![](img/v0.4-timed-run/range.jpg) | ![](img/v0.4-timed-run/room1-door.jpg) | ![](img/v0.4-timed-run/overwatch.jpg) | ![](img/v0.4-timed-run/room2.jpg) |

## Next
- Real gun and gloved-arm models, a viewmodel FOV, a reload animation (art step 2).
- Enemy AI that shoots back.
