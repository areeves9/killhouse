// Look mode: "realistic" (PBR materials, environment light, tone mapping) or "toon" (the v0.2-v0.5 cel look).
//
// The pure rules (what each mode means, how to toggle, texture scale) are plain functions so they can be tested.
// `look` is the one runtime switch: meshes register their toon and PBR materials once, and flipping the mode
// just swaps which of the two cached materials each mesh points at. Nothing is created or destroyed on a
// switch, so toggling never leaks GPU memory.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type LookMode = 'realistic' | 'toon';
export const LOOK_KEY = 'killhouse.look';

export interface LookSettings {
  toneMapping: THREE.ToneMapping;
  exposure: number;
  /** Image-based light from the environment map; 0 = none. */
  environment: number;
  /** Hemisphere fill intensity in the world scene and in the viewmodel scene. */
  hemi: { world: number; viewmodel: number };
  /** Ink outline hulls visible. */
  outlines: boolean;
}

const SETTINGS: Record<LookMode, LookSettings> = {
  toon: {
    toneMapping: THREE.NoToneMapping,
    exposure: 1,
    environment: 0,
    hemi: { world: 1.2, viewmodel: 1.6 },
    outlines: true,
  },
  realistic: {
    toneMapping: THREE.ACESFilmicToneMapping,
    exposure: 0.8,
    environment: 0.5,
    hemi: { world: 0.15, viewmodel: 0.15 },
    outlines: false,
  },
};

export const lookSettings = (mode: LookMode): LookSettings => SETTINGS[mode];
export const toggleLook = (mode: LookMode): LookMode => (mode === 'realistic' ? 'toon' : 'realistic');
/** Anything unrecognised (first run, a stale value) falls back to the default, realistic. */
export const parseLook = (raw: string | null | undefined): LookMode => (raw === 'toon' ? 'toon' : 'realistic');

/**
 * Texture repeat so one tile covers `metres` of surface. Box UVs are already in units of `tileMetres`
 * (see boxGeo in surfaces.ts), so a texture wanting a different real-world size just rescales the repeat.
 */
export const textureRepeat = (metres: number, tileMetres: number): number => tileMetres / metres;

/** Which of a mesh's two materials to show. */
export const pickMaterial = <T>(mode: LookMode, toon: T, pbr: T): T => (mode === 'toon' ? toon : pbr);

interface Tracked {
  mesh: THREE.Mesh;
  toon: THREE.Material;
  pbr: THREE.Material;
}
interface Rig {
  scene: THREE.Scene;
  hemi: THREE.HemisphereLight;
  kind: 'world' | 'viewmodel';
}

class LookController {
  mode: LookMode = 'realistic';
  private renderer: THREE.WebGLRenderer | null = null;
  private env: THREE.Texture | null = null;
  private tracked: Tracked[] = [];
  private outlines: THREE.Object3D[] = [];
  private rigs: Rig[] = [];
  private twins = new WeakMap<THREE.Material, THREE.Material>();

  /** Call once with the renderer; builds the shared environment map (one PMREM texture, never rebuilt). */
  init(renderer: THREE.WebGLRenderer, saved?: string | null): void {
    this.renderer = renderer;
    this.mode = parseLook(saved);
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.env = pmrem.fromScene(room, 0.04).texture;
    pmrem.dispose();
    room.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.apply();
  }

  /** A scene whose lighting follows the mode. */
  addRig(scene: THREE.Scene, hemi: THREE.HemisphereLight, kind: Rig['kind']): void {
    this.rigs.push({ scene, hemi, kind });
    this.apply();
  }

  /** Declare which PBR material stands in for a toon one (used by bakes that only see the toon material). */
  pair(toon: THREE.Material, pbr: THREE.Material): void {
    this.twins.set(toon, pbr);
  }
  pairOf(toon: THREE.Material): THREE.Material | undefined {
    return this.twins.get(toon);
  }

  /** Register a mesh: it shows `toon` or `pbr` (default: the declared twin of its current material). */
  track(mesh: THREE.Mesh, toon: THREE.Material = mesh.material as THREE.Material, pbr = this.twins.get(toon)): void {
    if (!pbr) return;
    this.tracked.push({ mesh, toon, pbr });
    mesh.material = pickMaterial(this.mode, toon, pbr);
  }

  /** Register an ink hull: visible only in modes that draw outlines. */
  trackOutline(hull: THREE.Object3D): void {
    this.outlines.push(hull);
    hull.visible = lookSettings(this.mode).outlines;
  }

  set(mode: LookMode): void {
    this.mode = mode;
    this.apply();
  }

  toggle(): LookMode {
    this.set(toggleLook(this.mode));
    try {
      localStorage.setItem(LOOK_KEY, this.mode);
    } catch {
      /* private mode: the choice just doesn't persist */
    }
    return this.mode;
  }

  private apply(): void {
    const s = lookSettings(this.mode);
    if (this.renderer) {
      this.renderer.toneMapping = s.toneMapping;
      this.renderer.toneMappingExposure = s.exposure;
    }
    for (const r of this.rigs) {
      r.scene.environment = s.environment > 0 ? this.env : null;
      r.scene.environmentIntensity = s.environment;
      r.hemi.intensity = s.hemi[r.kind];
    }
    for (const t of this.tracked) t.mesh.material = pickMaterial(this.mode, t.toon, t.pbr);
    for (const o of this.outlines) o.visible = s.outlines;
  }
}

export const look = new LookController();
