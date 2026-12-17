# 2026-12-15: Focus, head bob, low ready

**Tag:** `v0.3-focus-lowready` · **PR:** #2

## What changed
- **Focus:** a light zoom (75° to 63° field of view) separate from aiming down sights. It's on Z or a light pull of L2,
  and a full L2 pull aims down sights.
- **Tighter spread for deliberate movement:** the crosshair pips close in when crouched or slow-walking.
- **Head bob:** driven by distance walked, not time. One step = π of phase, with the lowest point at each footfall and
  a sideways sway over the planted foot. Separate gaits for slow, walk, sprint and crouch.
- **Low ready:** a toggle (X / D-pad down) that tips the rifle down, pivoting at the grip hand. Firing or aiming
  brings it back up.
- **Fix:** forward movement felt "sticky".

## Why
To make movement feel like a person rather than a floating camera, and to reward slow, deliberate play, which is
the heart of a tactical shooter.

## What I learned
- Tying the bob to **distance** rather than time means it can never drift out of step with the feet.
- Recording a frame-by-frame log in headless Chrome is a good way to find feel bugs that are hard to describe.

## Problems and fixes
- **Sticky movement:** the frame log showed speed dropping to zero for one frame about every second. Cause: a
  constant downward push into the floor, plus feeding the controller's actual movement back into velocity. Fix: no
  downward push while grounded, and only clamp velocity when touching a real wall (contact normal not facing up).
- **Low-ready pose:** pivoting at the gun's origin swung the stock into view, and pivoting at the butt pushed the gun
  off-screen. Pivoting at the grip looked right.

## Stack snapshot
No stack changes since v0.2. New pure module `headBob.ts` with tests.

## Screenshots
| Spawn | Range | Room 1 door | Overwatch | Room 2 (not built yet) |
|---|---|---|---|---|
| ![](img/v0.3-focus-lowready/spawn.jpg) | ![](img/v0.3-focus-lowready/range.jpg) | ![](img/v0.3-focus-lowready/room1-door.jpg) | ![](img/v0.3-focus-lowready/overwatch.jpg) | ![](img/v0.3-focus-lowready/room2.jpg) |
