// Training facility: every solid is an axis-aligned box with a matching Rapier collider.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { OUTLINE, addOutline, outlinedBox, pbr, surface, toon, type Surface } from './surfaces';
import { look } from './look';
import type { Area, Course } from './run';
import { buildEnemy, type Enemy } from './enemy';
import { DAMAGE } from './combat';
import { loadProp, placeProp, type Bounds } from './props';

const C = {
  hostile: 0xd8572a,
  friendly: 0x3f7fd0,
  post: 0x2a2c2e,
};

export interface Target {
  pivot: THREE.Group;
  collider: RAPIER.Collider;
  friendly: boolean;
  down: boolean;
  /** 0 = standing, 1 = flat. */
  fall: number;
  /** Shot since the last reset (a lowered, never-popped target is down but not hit). */
  hit: boolean;
  /** Course zone that pops this target up; range targets have none. */
  zone?: string;
  /** Seconds until it pops up, or -1 if not waiting. */
  popIn: number;
}

/** A course hostile: a placeholder enemy plus its run state. */
export interface CourseEnemy {
  enemy: Enemy;
  zone: string;
  hp: number;
  dead: boolean;
  /** Shown and shootable (the zone has triggered, or no run is under way). */
  active: boolean;
}

/** hp left after a player shot; a head hit does `headshotMul` times the damage. */
export function applyEnemyHit(hp: number, head: boolean): { hp: number; dead: boolean } {
  const left = Math.max(0, hp - DAMAGE.playerShot * (head ? DAMAGE.headshotMul : 1));
  return { hp: left, dead: left <= 0 };
}

/** Run-score inputs from the course enemies: every one is a hostile, the dead ones are down. */
export function enemyTally(enemies: { dead: boolean }[]): { hostiles: number; hostilesDown: number } {
  return { hostiles: enemies.length, hostilesDown: enemies.filter((e) => e.dead).length };
}

export interface Door {
  hinge: THREE.Group;
  body: RAPIER.RigidBody;
  /** Current and goal swing angle, radians around Y. 0 = closed. */
  angle: number;
  goal: number;
}

export interface Level {
  targets: Map<number, Target>;
  /** Course hostiles. */
  enemies: CourseEnemy[];
  /** Keyed by head/torso collider handle, so a raycast hit can find its enemy. */
  enemyByCollider: Map<number, { e: CourseEnemy; head: boolean }>;
  /** Keyed by collider handle, so a raycast hit can find its door. */
  doors: Map<number, Door>;
  /** Open (away from the player) or close a door. */
  toggleDoor(door: Door, playerPos: THREE.Vector3): void;
  spawn: THREE.Vector3;
  /** Returns how many targets popped up this frame. */
  update(dt: number): number;
  resetTargets(): void;
  course: Course;
  /** Lay every course target flat, ready for a run. */
  lowerCourse(): void;
  /** Pop up a zone's targets, staggered. */
  popZone(id: string): void;
}

export function buildLevel(scene: THREE.Scene, world: RAPIER.World): Level {
  look.pair(toon(C.post), pbr(C.post, 0.45, 0.6)); // painted steel: target stands, door knob
  /** Box from min corner (x0,y0,z0) to max corner (x1,y1,z1). Corner form makes layout easier to read. */
  /** Crate boxes, swapped for the Blender crate model once it loads (the textured box stays if it fails). */
  const crates: { mesh: THREE.Mesh; bounds: Bounds }[] = [];
  function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, look: Surface): void {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const [cx, cy, cz] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    // The floor is one huge slab: an outline on it would only show at the far edges.
    const mesh = outlinedBox(w, h, d, surface(look), look === 'tile' ? 0 : OUTLINE.world);
    mesh.position.set(cx, cy, cz);
    scene.add(mesh);
    world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(cx, cy, cz));
    if (look === 'crate') crates.push({ mesh, bounds: { min: [x0, y0, z0], max: [x1, y1, z1] } });
  }

  // --- Shell: floor and perimeter (x -20..20, z -30..20) ---
  box(-20, -0.5, -30, 20, 0, 20, 'tile');
  box(-20.5, 0, -30.5, 20.5, 5, -30, 'plaster');
  box(-20.5, 0, 20, 20.5, 5, 20.5, 'plaster');
  box(-20.5, 0, -30, -20, 5, 20, 'plaster');
  box(20, 0, -30, 20.5, 5, 20, 'plaster');

  // --- Firing range (left): bench, lane dividers ---
  box(-19, 0, 7.5, -7, 1.1, 8.1, 'wood'); // bench, shoot over it
  for (const x of [-19.2, -13, -6.8]) box(x - 0.1, 0, -28, x + 0.1, 2.5, 7.5, 'concrete');
  box(-20, 0, -29.5, -6.7, 4, -29, 'wood'); // backstop

  // --- Center: pillars for leaning, low wall for crouch cover, crates ---
  box(-1.5, 0, -2.6, -0.5, 4, -1.6, 'concrete');
  box(2.5, 0, -7.5, 3.5, 4, -6.5, 'concrete');
  box(-2, 0, 3, 4, 1.0, 3.4, 'concrete'); // waist-high wall
  box(-4.5, 0, -10, -3.3, 1.2, -8.8, 'crate');
  box(-4.3, 1.2, -9.8, -3.5, 2.0, -9.0, 'crate');
  box(0.5, 0, -12, 1.7, 1.2, -10.8, 'crate');

  // --- Crawl tunnel: 1.3m clearance, crouch-only ---
  box(2.6, 0, -16, 2.9, 1.3, -12, 'metal');
  box(5.1, 0, -16, 5.4, 1.3, -12, 'metal');
  box(2.6, 1.3, -16, 5.4, 1.55, -12, 'concrete');

  // --- Stairs up to an overwatch platform (0.2m steps; autostep handles them) ---
  for (let i = 0; i < 6; i++) box(14, 0, 3.5 - i * 0.5, 17, (i + 1) * 0.2, 4 - i * 0.5, 'concrete');
  box(12, 0, -3, 18, 1.2, 1.0, 'concrete');
  box(12, 1.2, -3.1, 18, 2.2, -3, 'metal'); // railing (front lip)

  // --- Room with a doorway (x 8..18, z -18..-6) ---
  const H = 3;
  box(8, 0, -18.2, 18.2, H, -18, 'brick'); // back
  box(8, 0, -18, 8.2, H, -6, 'brick'); // left
  box(18, 0, -18, 18.2, H, -6, 'brick'); // right
  box(8, 0, -6.2, 11.8, H, -6, 'brick'); // front, left of door
  box(13.6, 0, -6.2, 18.2, H, -6, 'brick'); // front, right of door
  box(11.8, 2.2, -6.2, 13.6, H, -6, 'brick'); // lintel
  box(13.5, 0, -12.5, 15, 1.1, -11.5, 'crate'); // cover inside

  // --- Hinged door in that doorway ---
  const doors = new Map<number, Door>();
  function door(hx: number, hz: number, width: number, height: number): void {
    const hinge = new THREE.Group();
    hinge.position.set(hx, 0, hz);
    const panel = outlinedBox(width - 0.04, height - 0.02, 0.05, surface('metal'), OUTLINE.prop);
    panel.position.set(width / 2, height / 2, 0);
    const knob = outlinedBox(0.05, 0.05, 0.12, toon(C.post), OUTLINE.prop);
    knob.position.set(width - 0.15, 1.0, 0);
    hinge.add(panel, knob);
    scene.add(hinge);

    // Kinematic body at the hinge: rotating it swings the collider, and the player collides with it.
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(hx, 0, hz));
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(width / 2 - 0.04, height / 2 - 0.01, 0.03).setTranslation(width / 2, height / 2, 0),
      body,
    );
    doors.set(collider.handle, { hinge, body, angle: 0, goal: 0 });
  }
  door(11.8, -6.1, 1.8, 2.2);

  // --- Room 2 (x 7..19, z 7..19): entered by a door from the north, split by a partition into two halves ---
  box(6.8, 0, 6.8, 8.6, H, 7, 'plaster'); // north wall, left of door
  box(10.4, 0, 6.8, 19.2, H, 7, 'plaster'); // north wall, right of door
  box(8.6, 2.2, 6.8, 10.4, H, 7, 'plaster'); // lintel
  box(6.8, 0, 7, 7, H, 19, 'plaster'); // west
  box(19, 0, 7, 19.2, H, 19, 'plaster'); // east
  box(6.8, 0, 19, 19.2, H, 19.2, 'plaster'); // south
  box(7, 0, 12.4, 14.5, H, 12.6, 'plaster'); // partition; gap at x 14.5..19 leads to the back half
  box(10.8, 0, 14.6, 12, 1.1, 15.8, 'crate'); // cover in the back half
  door(8.6, 6.9, 1.8, 2.2);

  // --- Targets ---
  const targets = new Map<number, Target>();
  const plateGeo = new THREE.BoxGeometry(0.5, 0.7, 0.04);
  const headGeo = new THREE.BoxGeometry(0.22, 0.25, 0.04);
  const postGeo = new THREE.BoxGeometry(0.05, 0.6, 0.05);

  function target(x: number, y: number, z: number, rotY = 0, friendly = false, zone?: string): void {
    const color = friendly ? C.friendly : C.hostile;
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    pivot.rotation.order = 'YXZ'; // fall around the target's own X axis
    pivot.rotation.y = rotY;
    const post = new THREE.Mesh(postGeo, toon(C.post));
    post.position.y = 0.3;
    const plate = new THREE.Mesh(plateGeo, toon(color));
    plate.position.y = 0.95;
    const head = new THREE.Mesh(headGeo, toon(color));
    head.position.y = 1.43;
    // Realistic: paper target (ring picture tinted hostile/friendly) on the plate, plain card for the head.
    look.track(plate, toon(color), pbr(color, 0.95, 0, 'target'));
    look.track(head, toon(color), pbr(color, 0.9));
    look.track(post);
    const dims: [number, number, number][] = [[0.05, 0.6, 0.05], [0.5, 0.7, 0.04], [0.22, 0.25, 0.04]];
    [post, plate, head].forEach((m, i) => {
      m.castShadow = true;
      addOutline(m, ...dims[i], OUTLINE.prop);
      pivot.add(m);
    });
    scene.add(pivot);

    // Collider covers plate + head, rotated with the target.
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.25, 0.48, 0.03)
        .setTranslation(x, y + 1.08, z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
    targets.set(collider.handle, { pivot, collider, friendly, down: false, hit: false, fall: 0, zone, popIn: -1 });
  }

  /** Rotation that turns a target's face toward a point on the floor plan. */
  const facing = (x: number, z: number, vx: number, vz: number) => Math.atan2(vx - x, vz - z);
  const enemies: CourseEnemy[] = [];
  const enemyByCollider = new Map<number, { e: CourseEnemy; head: boolean }>();
  /** Seconds until an enemy's zone shows it, or -1 if not waiting. */
  const enemyPopIn = new Map<CourseEnemy, number>();
  const hostile = (x: number, y: number, z: number, rotY: number, zone: string) => {
    const enemy = buildEnemy(scene, world, x, y, z, rotY);
    const e: CourseEnemy = { enemy, zone, hp: DAMAGE.enemyHp, dead: false, active: true };
    enemies.push(e);
    enemyByCollider.set(enemy.head.handle, { e, head: true });
    enemyByCollider.set(enemy.torso.handle, { e, head: false });
    enemyPopIn.set(e, -1);
  };
  const friendly = (x: number, y: number, z: number, rotY: number, zone: string) => target(x, y, z, rotY, true, zone);

  // Range lanes at 10 / 20 / 33 m from the bench: always up, free practice outside the course.
  target(-16, 0, -2);
  target(-10, 0, -12);
  target(-16, 0, -25);
  target(-10, 0, -25, 0, true);

  // Course. Each zone's targets pop up when the player walks into it.
  hostile(3, 0, 1.6, 0, 'center'); // behind the waist-high wall
  hostile(1.5, 0, -1.2, 0, 'center');
  friendly(-1, 0, -4.2, 0, 'center'); // half hidden by the pillar
  hostile(-3.9, 0, -12, 0, 'deep');
  hostile(4, 0, -19, -0.3, 'deep'); // past the crawl tunnel
  hostile(13, 1.2, -2.5, facing(13, -2.5, 9, 2), 'platform');
  hostile(16.5, 1.2, -2.5, facing(16.5, -2.5, 9, 2), 'platform');
  hostile(10, 0, -16, 0.4, 'room1');
  hostile(16.5, 0, -15, -0.4, 'room1');
  friendly(12.5, 0, -16.5, 0, 'room1');
  hostile(17.5, 0, 9, facing(17.5, 9, 9.5, 7.5), 'room2a');
  hostile(13, 0, 11.7, facing(13, 11.7, 9.5, 7.5), 'room2a');
  friendly(10.2, 0, 11.7, facing(10.2, 11.7, 9.5, 7.5), 'room2a');
  hostile(7.8, 0, 13.8, facing(7.8, 13.8, 16.5, 13.5), 'room2b');
  hostile(11.4, 0, 18.3, facing(11.4, 18.3, 16.5, 13.5), 'room2b');
  friendly(17.8, 0, 18.2, facing(17.8, 18.2, 16.5, 13.5), 'room2b');

  // --- Course: start pad by the spawn, exit gate at the back of room 2 ---
  const course: Course = {
    start: { x0: -2, z0: 10, x1: 2, z1: 14 },
    exit: { x0: 7.2, z0: 16.2, x1: 10, z1: 18.8 },
    zones: [
      { id: 'center', area: { x0: -6, z0: -8, x1: 7, z1: 9.5 } },
      { id: 'deep', area: { x0: -6, z0: -20, x1: 7, z1: -8 } },
      { id: 'platform', area: { x0: 6, z0: -6, x1: 12, z1: 6.8 } },
      { id: 'room1', area: { x0: 8.2, z0: -18, x1: 18, z1: -6.2 } },
      { id: 'room2a', area: { x0: 7, z0: 7, x1: 19, z1: 12.4 } },
      { id: 'room2b', area: { x0: 14.5, z0: 12.6, x1: 19, z1: 19 } },
    ],
  };
  floorSign(course.start, 'START', '#2f8f4e');
  floorSign(course.exit, 'EXIT', '#c4502a', true); // read while walking west into it

  /** Painted floor marking with a label, flush on the tiles (no collider). */
  function floorSign(a: Area, label: string, color: string, facingWest = false): void {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#d9d4c7';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = color;
    g.lineWidth = 18;
    g.strokeRect(14, 14, 228, 228);
    g.fillStyle = color;
    g.font = 'bold 54px ui-monospace, Menlo, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const decal = { map: tex, polygonOffset: true, polygonOffsetFactor: -1 };
    const mesh = new THREE.Mesh(
      facingWest ? new THREE.PlaneGeometry(a.z1 - a.z0, a.x1 - a.x0) : new THREE.PlaneGeometry(a.x1 - a.x0, a.z1 - a.z0),
      new THREE.MeshToonMaterial(decal),
    );
    look.track(mesh, mesh.material as THREE.Material, new THREE.MeshStandardMaterial({ ...decal, roughness: 0.7 }));
    mesh.rotation.set(-Math.PI / 2, 0, facingWest ? Math.PI / 2 : 0); // text top points north (or west)
    mesh.position.set((a.x0 + a.x1) / 2, 0.002, (a.z0 + a.z1) / 2);
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    scene.add(mesh);
  }

  // Colliders stay the boxes above; only the visuals change.
  loadProp(`${import.meta.env.BASE_URL}models/crate.glb`)
    .then((model) => {
      for (const c of crates) {
        scene.remove(c.mesh);
        scene.add(placeProp(model, c.bounds, OUTLINE.world));
      }
    })
    .catch((err) => console.warn('crate model did not load; keeping box crates', err));

  const DOOR_OPEN = THREE.MathUtils.degToRad(100);
  const DOOR_SPEED = 3.2; // rad/s
  const q = new THREE.Quaternion();

  return {
    targets,
    enemies,
    enemyByCollider,
    doors,
    spawn: new THREE.Vector3(0, 0, 12),
    course,
    lowerCourse() {
      for (const t of targets.values()) {
        if (!t.zone) continue;
        t.down = true;
        t.hit = false;
        t.popIn = -1;
        t.collider.setEnabled(false);
      }
      for (const e of enemies) {
        e.active = false;
        enemyPopIn.set(e, -1);
        e.enemy.setVisible(false);
        e.enemy.setCollidable(false);
      }
    },
    popZone(id: string) {
      let i = 0;
      for (const t of targets.values()) if (t.zone === id) t.popIn = 0.15 + 0.3 * i++;
      for (const e of enemies) if (e.zone === id) enemyPopIn.set(e, 0.15 + 0.3 * i++);
    },
    toggleDoor(d: Door, playerPos: THREE.Vector3) {
      if (d.goal !== 0) {
        d.goal = 0;
        return;
      }
      // Doors are built closed along +x, so a positive angle swings the free end toward -z.
      // Swing away from the player: positive if they stand on the +z side.
      const side = Math.sign(playerPos.z - d.hinge.position.z) || 1;
      d.goal = side * DOOR_OPEN;
    },
    update(dt: number) {
      for (const d of doors.values()) {
        if (d.angle === d.goal) continue;
        const step = DOOR_SPEED * dt;
        d.angle = Math.abs(d.goal - d.angle) <= step ? d.goal : d.angle + Math.sign(d.goal - d.angle) * step;
        d.hinge.rotation.y = d.angle;
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, d.angle);
        d.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
      let popped = 0;
      for (const t of targets.values()) {
        if (t.popIn >= 0) {
          t.popIn -= dt;
          if (t.popIn < 0) {
            t.down = false;
            t.collider.setEnabled(true);
            popped++;
          }
        }
        const goal = t.down ? 1 : 0;
        t.fall += Math.sign(goal - t.fall) * Math.min(Math.abs(goal - t.fall), dt * 7);
        t.pivot.rotation.x = -t.fall * t.fall * (Math.PI / 2); // ease-in, falls away from shooter
      }
      for (const e of enemies) {
        const wait = enemyPopIn.get(e)!;
        if (wait >= 0) {
          enemyPopIn.set(e, wait - dt);
          if (wait - dt < 0) {
            e.active = true;
            e.enemy.setVisible(true);
            e.enemy.setCollidable(true);
            popped++;
          }
        }
        e.enemy.update(dt);
      }
      return popped;
    },
    resetTargets() {
      for (const t of targets.values()) {
        t.down = false;
        t.hit = false;
        t.popIn = -1;
        t.collider.setEnabled(true);
      }
      for (const e of enemies) {
        e.hp = DAMAGE.enemyHp;
        e.dead = false;
        e.active = true;
        enemyPopIn.set(e, -1);
        e.enemy.setPose('idle');
        e.enemy.setVisible(true);
        e.enemy.setCollidable(true);
      }
    },
  };
}
