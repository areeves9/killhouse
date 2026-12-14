// Gray-box training facility: every solid is an axis-aligned box with a matching Rapier collider.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const gradient = (() => {
  const tones = new Uint8Array([70, 140, 205, 255]);
  const tex = new THREE.DataTexture(tones, tones.length, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

const materials = new Map<number, THREE.MeshToonMaterial>();
export function toon(color: number): THREE.MeshToonMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradient });
    materials.set(color, m);
  }
  return m;
}

const C = {
  floor: 0x8a8478,
  wall: 0xc9c2b4,
  trim: 0x6d7a80,
  crate: 0xb07a3c,
  concrete: 0x9a9a92,
  hostile: 0xd8572a,
  friendly: 0x3f7fd0,
  post: 0x333333,
  door: 0x7a5230,
};

export interface Target {
  pivot: THREE.Group;
  collider: RAPIER.Collider;
  friendly: boolean;
  down: boolean;
  /** 0 = standing, 1 = flat. */
  fall: number;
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
  /** Keyed by collider handle, so a raycast hit can find its door. */
  doors: Map<number, Door>;
  /** Open (away from the player) or close a door. */
  toggleDoor(door: Door, playerPos: THREE.Vector3): void;
  spawn: THREE.Vector3;
  update(dt: number): void;
  resetTargets(): void;
}

export function buildLevel(scene: THREE.Scene, world: RAPIER.World): Level {
  const geo = new THREE.BoxGeometry(1, 1, 1);

  /** Box from min corner (x0,y0,z0) to max corner (x1,y1,z1). Corner form makes layout easier to read. */
  function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number): void {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const [cx, cy, cz] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const mesh = new THREE.Mesh(geo, toon(color));
    mesh.scale.set(w, h, d);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(cx, cy, cz));
  }

  // --- Shell: floor and perimeter (x -20..20, z -30..20) ---
  box(-20, -0.5, -30, 20, 0, 20, C.floor);
  box(-20.5, 0, -30.5, 20.5, 5, -30, C.wall);
  box(-20.5, 0, 20, 20.5, 5, 20.5, C.wall);
  box(-20.5, 0, -30, -20, 5, 20, C.wall);
  box(20, 0, -30, 20.5, 5, 20, C.wall);

  // --- Firing range (left): bench, lane dividers ---
  box(-19, 0, 7.5, -7, 1.1, 8.1, C.trim); // bench, shoot over it
  for (const x of [-19.2, -13, -6.8]) box(x - 0.1, 0, -28, x + 0.1, 2.5, 7.5, C.concrete);
  box(-20, 0, -29.5, -6.7, 4, -29, C.concrete); // backstop

  // --- Center: pillars for leaning, low wall for crouch cover, crates ---
  box(-1.5, 0, -2.6, -0.5, 4, -1.6, C.concrete);
  box(2.5, 0, -7.5, 3.5, 4, -6.5, C.concrete);
  box(-2, 0, 3, 4, 1.0, 3.4, C.concrete); // waist-high wall
  box(-4.5, 0, -10, -3.3, 1.2, -8.8, C.crate);
  box(-4.3, 1.2, -9.8, -3.5, 2.0, -9.0, C.crate);
  box(0.5, 0, -12, 1.7, 1.2, -10.8, C.crate);

  // --- Crawl tunnel: 1.3m clearance, crouch-only ---
  box(2.6, 0, -16, 2.9, 1.3, -12, C.trim);
  box(5.1, 0, -16, 5.4, 1.3, -12, C.trim);
  box(2.6, 1.3, -16, 5.4, 1.55, -12, C.concrete);

  // --- Stairs up to an overwatch platform (0.2m steps; autostep handles them) ---
  for (let i = 0; i < 6; i++) box(14, 0, 3.5 - i * 0.5, 17, (i + 1) * 0.2, 4 - i * 0.5, C.concrete);
  box(12, 0, -3, 18, 1.2, 1.0, C.concrete);
  box(12, 1.2, -3.1, 18, 2.2, -3, C.trim); // railing (front lip)

  // --- Room with a doorway (x 8..18, z -18..-6) ---
  const H = 3;
  box(8, 0, -18.2, 18.2, H, -18, C.wall); // back
  box(8, 0, -18, 8.2, H, -6, C.wall); // left
  box(18, 0, -18, 18.2, H, -6, C.wall); // right
  box(8, 0, -6.2, 11.8, H, -6, C.wall); // front, left of door
  box(13.6, 0, -6.2, 18.2, H, -6, C.wall); // front, right of door
  box(11.8, 2.2, -6.2, 13.6, H, -6, C.wall); // lintel
  box(13.5, 0, -12.5, 15, 1.1, -11.5, C.crate); // cover inside

  // --- Hinged door in that doorway ---
  const doors = new Map<number, Door>();
  function door(hx: number, hz: number, width: number, height: number): void {
    const hinge = new THREE.Group();
    hinge.position.set(hx, 0, hz);
    const panel = new THREE.Mesh(geo, toon(C.door));
    panel.scale.set(width - 0.04, height - 0.02, 0.05);
    panel.position.set(width / 2, height / 2, 0);
    panel.castShadow = panel.receiveShadow = true;
    const knob = new THREE.Mesh(geo, toon(C.post));
    knob.scale.set(0.05, 0.05, 0.12);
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

  // --- Targets ---
  const targets = new Map<number, Target>();
  const plateGeo = new THREE.BoxGeometry(0.5, 0.7, 0.04);
  const headGeo = new THREE.BoxGeometry(0.22, 0.25, 0.04);
  const postGeo = new THREE.BoxGeometry(0.05, 0.6, 0.05);

  function target(x: number, y: number, z: number, rotY = 0, friendly = false): void {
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
    for (const m of [post, plate, head]) {
      m.castShadow = true;
      pivot.add(m);
    }
    scene.add(pivot);

    // Collider covers plate + head, rotated with the target.
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.25, 0.48, 0.03)
        .setTranslation(x, y + 1.08, z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
    targets.set(collider.handle, { pivot, collider, friendly, down: false, fall: 0 });
  }

  // Range lanes at 10 / 20 / 33 m from the bench
  target(-16, 0, -2);
  target(-10, 0, -12);
  target(-16, 0, -25);
  target(-10, 0, -25, 0, true);
  // Center
  target(1.5, 0, -1.2);
  target(-3.9, 0, -12);
  target(4, 0, -19, -0.3);
  // On the platform, facing the floor
  target(13, 1.2, -2.5);
  target(16.5, 1.2, -2.5);
  // Room
  target(10, 0, -16, 0.4);
  target(16.5, 0, -15, -0.4);
  target(12.5, 0, -16.5, 0, true);

  const DOOR_OPEN = THREE.MathUtils.degToRad(100);
  const DOOR_SPEED = 3.2; // rad/s
  const q = new THREE.Quaternion();

  return {
    targets,
    doors,
    spawn: new THREE.Vector3(0, 0, 12),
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
      for (const t of targets.values()) {
        const goal = t.down ? 1 : 0;
        t.fall += Math.sign(goal - t.fall) * Math.min(Math.abs(goal - t.fall), dt * 7);
        t.pivot.rotation.x = -t.fall * t.fall * (Math.PI / 2); // ease-in, falls away from shooter
      }
    },
    resetTargets() {
      for (const t of targets.values()) {
        t.down = false;
        t.collider.setEnabled(true);
      }
    },
  };
}
