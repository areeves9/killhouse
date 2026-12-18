// The first-person rifle and gloved hands, modelled in code from primitives.
//
// Parts are authored as an ordinary scene graph (easy to read and tweak), then baked: every mesh is
// merged into one geometry per material, plus one ink hull for the outline. ~60 parts end up as
// ~8 draw calls. The left hand stays a separate bake so it can reach for the magazine on reload.
//
// Gun space: metres, sight line on y = 0, muzzle toward -z, before the 0.85 scale in weapon.ts.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { pbr, toon } from './surfaces';
import { look } from './look';

const C = {
  metal: 0x34373a, // parkerized steel
  metalLight: 0x4b4f53,
  polymer: 0x1e2023,
  rubber: 0x141517,
  glove: 0x555a45, // olive drab
  gloveDark: 0x2c2f25, // knuckle pads, palm patches
  sleeve: 0x2e3542,
  cuff: 0x252a33,
};
/** Toon material for the cel look, paired with a PBR twin for the realistic look. */
function vmMat(color: number, roughness: number, metalness = 0): THREE.Material {
  const t = toon(color);
  look.pair(t, pbr(color, roughness, metalness));
  return t;
}
const M = {
  metal: vmMat(C.metal, 0.45, 0.7),
  metalLight: vmMat(C.metalLight, 0.4, 0.7),
  polymer: vmMat(C.polymer, 0.5),
  rubber: vmMat(C.rubber, 0.85),
  glove: vmMat(C.glove, 0.9),
  gloveDark: vmMat(C.gloveDark, 0.8),
  sleeve: vmMat(C.sleeve, 0.95),
  cuff: vmMat(C.cuff, 0.9),
};
const INK = 0x15171a;
const INK_THICKNESS = 0.0018;

/** Muzzle tip in gun space, for the flash. */
export const MUZZLE = new THREE.Vector3(0, -0.048, -0.51);
/** Where the left hand goes to grab the magazine during a reload (offset from its handguard pose). */
export const LEFT_RELOAD = { offset: new THREE.Vector3(0.0, -0.1, 0.13), turn: new THREE.Euler(0.5, 0, -0.3) };

export interface Viewmodel {
  /** Rifle and right arm. */
  gun: THREE.Group;
  /** Left hand and forearm, a child of gun, posed on the handguard. */
  leftHand: THREE.Group;
  /** The magazine, separate so the reload can drop it. */
  magazine: THREE.Group;
}

export function buildViewmodel(): Viewmodel {
  const rifle = new THREE.Group();
  buildRifle(rifle);
  buildRightHand(rifle);
  const mag = new THREE.Group();
  buildMagazine(mag);
  const left = new THREE.Group();
  buildLeftHand(left);

  const gun = bake(rifle);
  const magazine = bake(mag);
  const leftHand = bake(left);
  gun.add(magazine, leftHand);
  return { gun, leftHand, magazine };
}

// ---------------------------------------------------------------------------
// Rifle: a compact 9 mm SMG in the classic roller-delayed style.

function buildRifle(g: THREE.Group): void {
  const metal = M.metal;
  const metalL = M.metalLight;
  const poly = M.polymer;

  // Receiver: round-topped sheet-metal tube with the magwell underneath.
  add(g, profile([[0.13, -0.034], [0.13, -0.086], [-0.055, -0.088], [-0.06, -0.118], [-0.115, -0.118],
    [-0.12, -0.088], [-0.17, -0.084], [-0.17, -0.034]], 0.044, 0.002), metal);
  add(g, tube(0.022, 0.3), metal, [0, -0.032, -0.02], [Math.PI / 2, 0, 0]);
  // Cocking tube runs forward over the barrel, with the handle sticking out on the left.
  add(g, tube(0.014, 0.2), metal, [0, -0.032, -0.27], [Math.PI / 2, 0, 0]);
  add(g, tube(0.0035, 0.032), metalL, [-0.028, -0.03, -0.31], [0, 0, Math.PI / 2 + 0.15]);
  add(g, new THREE.SphereGeometry(0.0062, 10, 6), poly, [-0.045, -0.028, -0.31]);
  // Weld seam and stamped grooves along the receiver side.
  for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.002, 0.006, 0.26), metalL, [s * 0.0225, -0.05, -0.02]);

  // Rear diopter: a ring aperture on a drum, with protective wings.
  add(g, new THREE.TorusGeometry(0.011, 0.0032, 6, 24), metal, [0, 0, 0.1]);
  add(g, tube(0.009, 0.034), metal, [0, -0.021, 0.1], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) add(g, new RoundedBoxGeometry(0.005, 0.022, 0.016, 1, 0.0015), metal, [s * 0.017, -0.004, 0.1]);
  // Front sight: hooded ring with a post, on a base clamped to the cocking tube.
  add(g, new THREE.TorusGeometry(0.011, 0.0025, 6, 20), metal, [0, 0, -0.355]);
  add(g, new THREE.BoxGeometry(0.0025, 0.013, 0.003), metal, [0, -0.0065, -0.355]);
  add(g, new RoundedBoxGeometry(0.014, 0.012, 0.02, 1, 0.002), metal, [0, -0.017, -0.355]);

  // Slim polymer handguard around the barrel, with grip ribs.
  add(g, profile([[-0.17, -0.04], [-0.17, -0.092], [-0.305, -0.085], [-0.335, -0.072], [-0.335, -0.045]], 0.05, 0.006), poly);
  for (let i = 0; i < 5; i++) {
    const z = -0.2 - i * 0.022;
    for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.003, 0.026, 0.005), M.rubber, [s * 0.026, -0.066, z]);
  }
  // Barrel and the three-lug muzzle.
  add(g, tube(0.0085, 0.13), metal, [0, -0.048, -0.4], [Math.PI / 2, 0, 0]);
  add(g, tube(0.0125, 0.015), metal, [0, -0.048, -0.462], [Math.PI / 2, 0, 0]);
  add(g, tube(0.0105, 0.038), metalL, [0, -0.048, -0.488], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    add(g, new THREE.BoxGeometry(0.006, 0.006, 0.012), metal,
      [Math.cos(a) * 0.012, -0.048 + Math.sin(a) * 0.012, -0.47]);
  }
  add(g, tube(0.0045, 0.004), M.rubber, [0, -0.048, -0.507], [Math.PI / 2, 0, 0], false); // bore

  // Polymer trigger group: housing plus a raked pistol grip with finger swells.
  add(g, profile([[-0.045, -0.084], [0.125, -0.084], [0.127, -0.1], [0.15, -0.205], [0.144, -0.218],
    [0.09, -0.218], [0.084, -0.2], [0.078, -0.17], [0.07, -0.15], [0.066, -0.125], [0.05, -0.106], [-0.045, -0.106]],
  0.034, 0.004), poly);
  // Trigger guard (a loop: outline with a hole) and the trigger.
  add(g, profile([[-0.045, -0.102], [0.058, -0.102], [0.064, -0.142], [-0.03, -0.142], [-0.05, -0.12]], 0.014, 0.0015,
    [[[-0.036, -0.108], [0.051, -0.108], [0.056, -0.134], [-0.026, -0.134], [-0.04, -0.118]]]), poly);
  add(g, new RoundedBoxGeometry(0.006, 0.026, 0.007, 1, 0.002), metalL, [0, -0.118, 0.022], [0.35, 0, 0]);
  // Fire selector on the left, above the grip.
  add(g, new RoundedBoxGeometry(0.004, 0.008, 0.024, 1, 0.0015), metalL, [-0.019, -0.095, 0.085], [-0.6, 0, 0]);
  add(g, tube(0.007, 0.004), metal, [-0.0185, -0.095, 0.085], [0, 0, Math.PI / 2]);

  // Fixed stock, ending in a rubber butt pad.
  // Kept short with a low comb so it stays out of the sight picture when aiming.
  add(g, profile([[0.12, -0.03], [0.33, -0.066], [0.34, -0.072], [0.34, -0.16], [0.325, -0.164], [0.25, -0.12],
    [0.16, -0.1], [0.12, -0.094]], 0.04, 0.005), poly);
  add(g, profile([[0.34, -0.064], [0.354, -0.064], [0.354, -0.168], [0.34, -0.168]], 0.044, 0.004), M.rubber);
  // Sling loop at the rear of the receiver.
  add(g, new THREE.TorusGeometry(0.008, 0.0018, 5, 14), metalL, [-0.024, -0.05, 0.12], [0, Math.PI / 2, 0]);
}

/** Curved 30-round magazine, top hidden in the magwell. */
function buildMagazine(g: THREE.Group): void {
  // Both edges are arcs around a centre ahead of the gun, so the magazine curves forward as it drops.
  const cz = -0.45;
  const cy = -0.11;
  const rear = 0.388; // radius of the rear edge: reaches z -0.062 at the top
  const front = 0.338;
  const T = 0.4;
  const pts: [number, number][] = [];
  const arc = (r: number, t: number): [number, number] => [cz + r * Math.cos(t), cy - r * Math.sin(t)];
  for (let i = 0; i <= 10; i++) pts.push(arc(rear, -0.04 + (i / 10) * (T + 0.04)));
  for (let i = 10; i >= 0; i--) pts.push(arc(front, -0.04 + (i / 10) * (T + 0.04)));
  add(g, profile(pts, 0.024, 0.002), M.metal);
  // Witness ribs down the sides, and a floor plate.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const [z, y] = arc((rear + front) / 2, 0.08 + i * 0.1);
      add(g, new THREE.BoxGeometry(0.002, 0.004, 0.026), M.metalLight, [s * 0.0125, y, z], [0.08 + i * 0.1, 0, 0]);
    }
  }
  const [pz, py] = arc((rear + front) / 2, T);
  add(g, new RoundedBoxGeometry(0.028, 0.008, 0.058, 1, 0.0025), M.polymer,
    [0, py - 0.004 * Math.cos(T), pz - 0.004 * Math.sin(T)], [T, 0, 0]);
}

// ---------------------------------------------------------------------------
// Gloved hands. Fingers are chains of capsules wrapped around an ellipse (the grip's cross-section).

interface Wrap {
  /** Half extents of what the hand holds, in the frame's x and z. */
  ax: number;
  az: number;
  /** Angle (radians, in the frame's xz plane, 0 = +x) where the knuckles sit. */
  start: number;
  /** +1 wraps toward +angle, -1 the other way. */
  dir: number;
}

const FINGER = { lengths: [0.024, 0.017, 0.014], radius: [0.0088, 0.0082, 0.0076] };

/** One finger: knuckle at `start`, height h along the frame's y, curling around the held shape. */
function wrapFinger(frame: THREE.Object3D, w: Wrap, h: number, scale = 1): void {
  const pts: THREE.Vector3[] = [];
  let a = w.start;
  const at = (ang: number, r: number) => new THREE.Vector3((w.ax + r) * Math.cos(ang), h, (w.az + r) * Math.sin(ang));
  pts.push(at(a, FINGER.radius[0] + 0.004));
  for (let i = 0; i < 3; i++) {
    const r = FINGER.radius[i];
    a += (w.dir * FINGER.lengths[i] * scale) / ((w.ax + w.az) / 2 + r);
    pts.push(at(a, r));
  }
  for (let i = 0; i < 3; i++) limb(frame, pts[i], pts[i + 1], FINGER.radius[i], M.glove);
  // Knuckle pad on the back of the first joint.
  const k = at(w.start, FINGER.radius[0] + 0.009);
  add(frame, new RoundedBoxGeometry(0.009, 0.012, 0.009, 1, 0.003), M.gloveDark, k.toArray(), [0, -w.start, 0]);
}

function buildRightHand(g: THREE.Group): void {
  // Frame on top of the pistol grip, y pointing up the grip's rake.
  const f = new THREE.Group();
  f.position.set(0, -0.1, 0.098);
  f.rotation.x = -0.22;
  g.add(f);
  const w: Wrap = { ax: 0.019, az: 0.027, start: -0.35, dir: -1 };
  // Middle, ring, little finger around the grip; the index rests along the trigger guard.
  wrapFinger(f, w, -0.032);
  wrapFinger(f, w, -0.052, 0.95);
  wrapFinger(f, w, -0.071, 0.8);
  const idx = [new THREE.Vector3(0.026, -0.012, -0.024), new THREE.Vector3(0.018, -0.012, -0.048),
    new THREE.Vector3(0.01, -0.012, -0.066), new THREE.Vector3(0.005, -0.014, -0.078)];
  for (let i = 0; i < 3; i++) limb(f, idx[i], idx[i + 1], FINGER.radius[i], M.glove);

  // Palm on the right-rear of the grip; back of the hand faces out.
  add(f, new RoundedBoxGeometry(0.024, 0.078, 0.07, 2, 0.01), M.glove, [0.03, -0.042, 0.014], [0, 0.3, 0]);
  add(f, new RoundedBoxGeometry(0.006, 0.05, 0.045, 1, 0.003), M.gloveDark, [0.043, -0.04, 0.02], [0, 0.3, 0]);
  // Thumb over the top, along the left side of the receiver.
  const th = [new THREE.Vector3(0.018, -0.012, 0.042), new THREE.Vector3(-0.004, 0.004, 0.036),
    new THREE.Vector3(-0.026, 0.006, 0.016), new THREE.Vector3(-0.03, 0.004, -0.008)];
  for (let i = 0; i < 3; i++) limb(f, th[i], th[i + 1], 0.0095 - i * 0.0006, M.glove);

  // Wrist, glove cuff and sleeve running back out of view.
  const wrist = new THREE.Vector3(0.036, -0.06, 0.07);
  const cuffEnd = new THREE.Vector3(0.07, -0.13, 0.16);
  limb(f, new THREE.Vector3(0.03, -0.045, 0.04), wrist, 0.024, M.glove);
  limb(f, wrist, cuffEnd, 0.027, M.cuff);
  limb(f, cuffEnd, new THREE.Vector3(0.15, -0.33, 0.48), 0.036, M.sleeve);
}

function buildLeftHand(g: THREE.Group): void {
  // Frame on the handguard axis, y pointing forward (-z in gun space), local z pointing up.
  const f = new THREE.Group();
  f.position.set(0, -0.066, -0.2);
  f.rotation.x = -Math.PI / 2;
  g.add(f);
  // C-grip from underneath: palm below-left, fingers curling up the right side.
  const w: Wrap = { ax: 0.028, az: 0.028, start: -0.75, dir: 1 };
  wrapFinger(f, w, 0.026);
  wrapFinger(f, w, 0.045);
  wrapFinger(f, w, 0.063, 0.95);
  wrapFinger(f, w, 0.079, 0.8);

  const palmAt = -1.95; // radians: below and to the left
  const r = 0.028 + 0.012;
  add(f, new RoundedBoxGeometry(0.07, 0.074, 0.024, 2, 0.01), M.glove,
    [r * Math.cos(palmAt), 0.05, r * Math.sin(palmAt)], [0, Math.PI / 2 - palmAt, 0]);
  // Thumb along the left side, pointing forward.
  const th = [new THREE.Vector3(-0.036, 0.018, -0.026), new THREE.Vector3(-0.04, 0.04, -0.006),
    new THREE.Vector3(-0.037, 0.06, 0.006), new THREE.Vector3(-0.033, 0.078, 0.012)];
  for (let i = 0; i < 3; i++) limb(f, th[i], th[i + 1], 0.0095 - i * 0.0006, M.glove);

  // Wrist hangs below-left, forearm runs back toward the elbow.
  const wrist = new THREE.Vector3(-0.035, -0.01, -0.06);
  const cuffEnd = new THREE.Vector3(-0.07, -0.08, -0.11);
  limb(f, new THREE.Vector3(-0.02, 0.03, -0.04), wrist, 0.024, M.glove);
  limb(f, wrist, cuffEnd, 0.027, M.cuff);
  limb(f, cuffEnd, new THREE.Vector3(-0.3, -0.46, -0.3), 0.036, M.sleeve);
}

// ---------------------------------------------------------------------------
// Authoring helpers.

type V3 = [number, number, number];

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], ink = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.userData.ink = ink;
  parent.add(m);
  return m;
}

/** A cylinder along y. */
const tube = (r: number, len: number) => new THREE.CylinderGeometry(r, r, len, 14);

/** A capsule from a to b: fingers, wrists, forearms. Round caps make the joints. */
function limb(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material): void {
  const d = b.clone().sub(a);
  const m = add(parent, new THREE.CapsuleGeometry(r, Math.max(0.0001, d.length()), 4, 10), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
}

/**
 * A side-profile cut-out, like a part laser-cut from sheet: points are (z, y) in gun space, extruded
 * `width` across x and centred, with bevelled edges. Holes are profiles too.
 */
function profile(pts: [number, number][], width: number, bevel: number, holes: [number, number][][] = []): THREE.BufferGeometry {
  const v = (p: [number, number][]) => p.map(([z, y]) => new THREE.Vector2(-z, y));
  const shape = new THREE.Shape(v(pts));
  for (const h of holes) shape.holes.push(new THREE.Path(v(h)));
  const depth = width - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.rotateY(Math.PI / 2); // shape x -> gun z (flipped back by the -z above), extrusion -> gun x
  geo.translate(-depth / 2, 0, 0);
  return geo;
}

// ---------------------------------------------------------------------------
// Baking: merge per material, one ink hull.

/**
 * Hull geometry for an outline: positions only, with coincident vertices welded so normals are
 * smooth across hard edges. Pushing along split normals would crack the outline open at corners.
 */
export function hullGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  const welded = mergeVertices(g, 1e-4);
  welded.computeVertexNormals();
  return welded;
}

/** Inverted hull pushed out along normals in the vertex shader, so curved parts get an even rim. */
function inkMaterial(thickness: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 transformed = position + normal * ${thickness.toFixed(5)};`,
    );
  };
  m.customProgramCacheKey = () => `vm-ink-${thickness}`;
  return m;
}
const ink = inkMaterial(INK_THICKNESS);

function bake(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const hulls: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    let g: THREE.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const list = byMat.get(o.material as THREE.Material) ?? [];
    list.push(g);
    byMat.set(o.material as THREE.Material, list);
    if (o.userData.ink) hulls.push(hullGeometry(g));
    o.geometry.dispose();
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    look.track(mesh); // swaps to the PBR twin in realistic mode
    out.add(mesh);
  }
  if (hulls.length) {
    const hull = new THREE.Mesh(mergeGeometries(hulls), ink);
    look.trackOutline(hull);
    out.add(hull);
  }
  return out;
}
