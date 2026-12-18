// Prop models made in Blender (public/models/*.glb). Only their geometry and base colours are used:
// materials come from the game's own toon/PBR caches, so props follow the look toggle like everything else.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { boxGeo, ink, pbr, toon } from './surfaces';
import { look } from './look';

/** Axis-aligned bounds as [x, y, z] corners. */
export interface Bounds {
  min: number[];
  max: number[];
}

/** Per-axis scale and position that stretch a model's bounds exactly onto a box. */
export function fitToBox(model: Bounds, box: Bounds): { scale: number[]; position: number[] } {
  const scale = [0, 1, 2].map((i) => (box.max[i] - box.min[i]) / (model.max[i] - model.min[i]));
  return { scale, position: [0, 1, 2].map((i) => box.min[i] - model.min[i] * scale[i]) };
}

export interface PropModel {
  parts: { geometry: THREE.BufferGeometry; toon: THREE.Material; pbr: THREE.Material }[];
  bounds: Bounds;
}

/** Loads a .glb, baking each mesh's transform into its geometry and swapping its material for the game's. */
export async function loadProp(url: string): Promise<PropModel> {
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const parts: PropModel['parts'] = [];
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const src = o.material as THREE.MeshStandardMaterial;
    const color = src.color.getHex();
    parts.push({
      geometry: (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld),
      toon: toon(color),
      pbr: pbr(color, src.roughness, src.metalness),
    });
  });
  const b = new THREE.Box3().setFromObject(gltf.scene);
  return { parts, bounds: { min: b.min.toArray(), max: b.max.toArray() } };
}

/** One copy of `model` stretched onto `box`, with a box-shaped ink outline `outline` metres thick (toon look). */
export function placeProp(model: PropModel, box: Bounds, outline: number): THREE.Group {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const fit = fitToBox(model.bounds, box);
  body.scale.fromArray(fit.scale);
  body.position.fromArray(fit.position);
  for (const p of model.parts) {
    const mesh = new THREE.Mesh(p.geometry, p.toon); // geometry is shared between copies
    mesh.castShadow = mesh.receiveShadow = true;
    look.track(mesh, p.toon, p.pbr);
    body.add(mesh);
  }
  root.add(body);
  if (outline > 0) {
    const [w, h, d] = [0, 1, 2].map((i) => box.max[i] - box.min[i]);
    const hull = new THREE.Mesh(boxGeo(w + 2 * outline, h + 2 * outline, d + 2 * outline), ink);
    hull.position.set((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
    hull.raycast = () => {}; // never pickable
    look.trackOutline(hull);
    root.add(hull);
  }
  return root;
}
