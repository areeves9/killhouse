// The "hybrid" look: code-drawn textures under toon lighting, with ink outlines.
// Everything visual about a surface lives here so level, door, targets and rifle stay consistent.
import * as THREE from 'three';
import { look } from './look';
import { PBR, seeded, textures, type PbrKind } from './textures';

export type Surface = 'brick' | 'concrete' | 'tile' | 'wood' | 'crate' | 'metal' | 'plaster';

/** Metres covered by one repeat of a texture, so detail keeps its real size on any box. */
export const TILE_METRES = 2;
const TEX_PX = 256;

/** Ink outline thickness in metres. */
export const OUTLINE = { world: 0.015, prop: 0.008 };

// Three light bands: shadow, mid, lit. Fewer bands = flatter, more graphic.
const gradient = (() => {
  const tex = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

const colorMats = new Map<number, THREE.MeshToonMaterial>();
/** Flat-colour toon material (targets, small parts, the rifle). */
export function toon(color: number): THREE.MeshToonMaterial {
  let m = colorMats.get(color);
  if (!m) {
    colorMats.set(color, (m = new THREE.MeshToonMaterial({ color, gradientMap: gradient })));
    look.pair(m, pbr(color)); // callers wanting a specific roughness/metalness re-pair it
  }
  return m;
}

const surfaceMats = new Map<Surface, THREE.MeshToonMaterial>();
/** Textured toon material. Textures are drawn on first use (needs a DOM canvas). */
export function surface(s: Surface): THREE.MeshToonMaterial {
  let m = surfaceMats.get(s);
  if (!m) {
    surfaceMats.set(s, (m = new THREE.MeshToonMaterial({ map: drawTexture(s), gradientMap: gradient })));
    look.pair(m, surfacePbr(s));
  }
  return m;
}

const pbrMats = new Map<string, THREE.MeshStandardMaterial>();
/** Realistic twin of a textured surface: colour + bump maps, per-surface roughness. Shared and cached. */
export function surfacePbr(kind: PbrKind): THREE.MeshStandardMaterial {
  let m = pbrMats.get(kind);
  if (!m) {
    const spec = PBR[kind];
    const t = textures(kind, TILE_METRES);
    m = new THREE.MeshStandardMaterial({
      map: t.map, bumpMap: t.bump, bumpScale: spec.bumpScale, roughness: spec.roughness, metalness: spec.metalness,
    });
    pbrMats.set(kind, m);
  }
  return m;
}

/**
 * Realistic material for small parts (targets, rifle, gloves): a colour, optionally tinting a texture.
 * Cached per setting so no two meshes ever build the same material.
 */
export function pbr(color: number, roughness = 0.7, metalness = 0, kind?: PbrKind): THREE.MeshStandardMaterial {
  const key = `${color}/${roughness}/${metalness}/${kind ?? ''}`;
  let m = pbrMats.get(key);
  if (!m) {
    const t = kind ? textures(kind, TILE_METRES) : undefined;
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    if (kind && t) Object.assign(m, { map: t.map, bumpMap: t.bump, bumpScale: PBR[kind].bumpScale });
    pbrMats.set(key, m);
  }
  return m;
}

export const ink = new THREE.MeshBasicMaterial({ color: 0x15171a, side: THREE.BackSide });

/** Box geometry whose UVs are in units of TILE_METRES, so textures tile instead of stretching. */
export function boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const faceSize = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // BoxGeometry face order: +x −x +y −y +z −z
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * faceSize[f][0]) / TILE_METRES, (uv.getY(i) * faceSize[f][1]) / TILE_METRES);
    }
  }
  return geo;
}

/**
 * A box mesh with an ink outline. The outline is an "inverted hull": a copy a little larger
 * than the box, drawing only its back faces in black, so it shows as a rim around the silhouette.
 */
export function outlinedBox(
  w: number, h: number, d: number,
  material: THREE.Material,
  outline = OUTLINE.world,
): THREE.Mesh {
  const mesh = new THREE.Mesh(boxGeo(w, h, d), material);
  mesh.castShadow = mesh.receiveShadow = true;
  look.track(mesh); // shows the PBR twin of `material` in realistic mode
  if (outline > 0) addOutline(mesh, w, h, d, outline);
  return mesh;
}

export function addOutline(mesh: THREE.Mesh, w: number, h: number, d: number, t: number): void {
  const hull = new THREE.Mesh(mesh.geometry, ink);
  hull.scale.set((w + 2 * t) / w, (h + 2 * t) / h, (d + 2 * t) / d);
  hull.castShadow = false;
  hull.raycast = () => {}; // never pickable
  look.trackOutline(hull); // hidden in realistic mode
  mesh.add(hull);
}

// ---------------------------------------------------------------------------
// Code-drawn textures. Seeded so they look the same on every load.

const tint = (hex: string, f: number) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();
type Draw = (g: CanvasRenderingContext2D, s: number, r: () => number) => void;

function speckle(g: CanvasRenderingContext2D, s: number, r: () => number, base: string, amount: number, count: number) {
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  const p = Math.max(1, s / 96);
  for (let i = 0; i < count; i++) {
    g.fillStyle = tint(base, 1 + (r() - 0.5) * amount);
    g.fillRect((r() * s) | 0, (r() * s) | 0, p, p);
  }
}

const DRAW: Record<Surface, Draw> = {
  brick(g, s, r) {
    speckle(g, s, r, '#8d8577', 0.25, s * 4);
    const rows = 8, bh = s / rows, bw = s / 4, m = s / 128;
    for (let y = 0; y < rows; y++) {
      for (let x = -1; x < 5; x++) {
        const ox = (y % 2) * (bw / 2);
        g.fillStyle = tint('#b0654a', 0.78 + r() * 0.32);
        g.fillRect(x * bw + ox + m, y * bh + m, bw - 2 * m, bh - 2 * m);
        g.fillStyle = 'rgba(0,0,0,.14)'; // painted underside shadow
        g.fillRect(x * bw + ox + m, y * bh + bh - s / 40, bw - 2 * m, s / 64);
        g.fillStyle = 'rgba(255,255,255,.08)'; // painted top highlight
        g.fillRect(x * bw + ox + m, y * bh + m, bw - 2 * m, s / 96);
      }
    }
  },
  concrete(g, s, r) {
    speckle(g, s, r, '#a3a29c', 0.3, s * 10);
    g.strokeStyle = 'rgba(0,0,0,.18)';
    g.lineWidth = Math.max(1, s / 128);
    g.strokeRect(0, 0, s, s);
    g.beginPath();
    g.moveTo(0, s / 2);
    g.lineTo(s, s / 2);
    g.stroke();
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(60,55,50,.035)';
      g.beginPath();
      g.arc(r() * s, r() * s, s * (0.05 + r() * 0.12), 0, 7);
      g.fill();
    }
    for (const [x, y] of [[0.12, 0.25], [0.88, 0.25], [0.12, 0.75], [0.88, 0.75]]) {
      g.fillStyle = 'rgba(0,0,0,.25)'; // form-tie holes
      g.beginPath();
      g.arc(x * s, y * s, s / 90, 0, 7);
      g.fill();
    }
  },
  plaster(g, s, r) {
    speckle(g, s, r, '#cfc8ba', 0.12, s * 6);
    g.fillStyle = 'rgba(70,60,50,.18)'; // scuffed skirting band at floor level
    g.fillRect(0, s * 0.94, s, s * 0.06);
  },
  tile(g, s, r) {
    const n = 4, ts = s / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        // Close tones: a checkerboard this large gets loud fast.
        g.fillStyle = (x + y) % 2 ? tint('#7a776f', 0.96 + r() * 0.08) : tint('#86837b', 0.96 + r() * 0.08);
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    const p = Math.max(1, s / 96);
    for (let i = 0; i < s * 6; i++) {
      g.fillStyle = `rgba(0,0,0,${r() * 0.12})`;
      g.fillRect((r() * s) | 0, (r() * s) | 0, p, p);
    }
    g.strokeStyle = '#5a5852';
    g.lineWidth = Math.max(1, s / 128);
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * ts, 0);
      g.lineTo(i * ts, s);
      g.moveTo(0, i * ts);
      g.lineTo(s, i * ts);
      g.stroke();
    }
  },
  wood(g, s, r) {
    const planks = 6, pw = s / planks;
    for (let i = 0; i < planks; i++) {
      const base = tint('#7a5232', 0.85 + r() * 0.3);
      g.fillStyle = base;
      g.fillRect(i * pw, 0, pw, s);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = tint(base, 0.8 + r() * 0.15);
        g.fillRect(i * pw + r() * pw, 0, Math.max(1, s / 128), s);
      }
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.fillRect(i * pw, 0, Math.max(1, s / 128), s);
    }
  },
  crate(g, s, r) {
    DRAW.wood(g, s, r);
    const b = s / 8;
    g.fillStyle = '#5b3c22';
    g.fillRect(0, 0, s, b);
    g.fillRect(0, s - b, s, b);
    g.fillRect(0, 0, b, s);
    g.fillRect(s - b, 0, b, s);
    g.save();
    g.translate(s / 2, s / 2);
    g.rotate(Math.PI / 4);
    g.fillRect(-s * 0.7, -b / 2, s * 1.4, b);
    g.restore();
  },
  metal(g, s, r) {
    speckle(g, s, r, '#55606a', 0.18, s * 6);
    g.strokeStyle = 'rgba(0,0,0,.35)';
    g.lineWidth = Math.max(1, s / 96);
    g.strokeRect(s * 0.12, s * 0.08, s * 0.76, s * 0.38);
    g.strokeRect(s * 0.12, s * 0.54, s * 0.76, s * 0.38);
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.fillRect(s * 0.12, s * 0.08, s * 0.76, Math.max(1, s / 96));
  },
};

function drawTexture(s: Surface): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = TEX_PX;
  DRAW[s](c.getContext('2d')!, TEX_PX, seeded(s.length * 7919 + s.charCodeAt(0)));
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
