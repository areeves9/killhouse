// Realistic-look textures, drawn once on <canvas> at load (no image files). Each surface gets a colour map
// plus a bump map made from the same picture, so mortar lines, grain and pits catch the light.
// Seeded, so they look the same on every load.
import * as THREE from 'three';
import { textureRepeat } from './look';

export type PbrKind = 'brick' | 'concrete' | 'tile' | 'wood' | 'crate' | 'metal' | 'plaster' | 'target';

export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PX = 512;

/** Surface response and real-world size of one texture tile (metres). */
export interface PbrSpec {
  roughness: number;
  metalness: number;
  metres: number;
  bumpScale: number;
}
export const PBR: Record<PbrKind, PbrSpec> = {
  concrete: { roughness: 0.92, metalness: 0, metres: 2, bumpScale: 2 },
  tile: { roughness: 0.82, metalness: 0, metres: 2, bumpScale: 1.5 },
  plaster: { roughness: 0.88, metalness: 0, metres: 1.6, bumpScale: 1.5 },
  brick: { roughness: 0.85, metalness: 0, metres: 2, bumpScale: 3 },
  wood: { roughness: 0.75, metalness: 0, metres: 1.2, bumpScale: 2 },
  crate: { roughness: 0.72, metalness: 0, metres: 1.2, bumpScale: 2 },
  metal: { roughness: 0.4, metalness: 0.6, metres: 2, bumpScale: 1 },
  target: { roughness: 0.95, metalness: 0, metres: 1, bumpScale: 0.5 },
};

type G = CanvasRenderingContext2D;
type R = () => number;

function speck(g: G, r: R, n: number, a: number): void {
  for (let i = 0; i < n; i++) {
    const v = r() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${a * r()})`;
    const s = 1 + r() * 2;
    g.fillRect(r() * PX, r() * PX, s, s);
  }
}
function blot(g: G, r: R, n: number, a: number, r0: number, r1: number): void {
  for (let i = 0; i < n; i++) {
    const x = r() * PX, y = r() * PX, rad = r0 + r() * (r1 - r0), v = r() < 0.5 ? 0 : 255;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${v},${v},${v},${a})`);
    gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
  }
}
const fill = (g: G, c: string) => {
  g.fillStyle = c;
  g.fillRect(0, 0, PX, PX);
};
const tint = (hex: string, f: number) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();

function concreteBase(g: G, r: R, color: string): void {
  fill(g, color);
  blot(g, r, 240, 0.09, 20, 90);
  speck(g, r, 9000, 0.22);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = 'rgba(0,0,0,.4)'; // air pits
    g.beginPath();
    g.arc(r() * PX, r() * PX, 0.6 + r() * 1.8, 0, 7);
    g.fill();
  }
}

const PAINT: Record<PbrKind, (g: G, r: R) => void> = {
  concrete(g, r) {
    concreteBase(g, r, '#a09f98');
    g.strokeStyle = 'rgba(0,0,0,.3)'; // pour joint
    g.lineWidth = 3;
    g.strokeRect(0, 0, PX, PX);
  },
  tile(g, r) {
    concreteBase(g, r, '#85837b');
    const n = 4, ts = PX / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        g.fillStyle = `rgba(${(x + y) % 2 ? '0,0,0' : '255,255,255'},.05)`;
        g.fillRect(x * ts, y * ts, ts, ts);
      }
    }
    g.strokeStyle = 'rgba(20,18,15,.55)'; // grout
    g.lineWidth = 5;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * ts, 0);
      g.lineTo(i * ts, PX);
      g.moveTo(0, i * ts);
      g.lineTo(PX, i * ts);
      g.stroke();
    }
  },
  plaster(g, r) {
    fill(g, '#d2cdbf');
    blot(g, r, 120, 0.05, 30, 110);
    speck(g, r, 4000, 0.12);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(40,35,30,${0.05 + r() * 0.12})`; // scuffs
      g.lineWidth = 1 + r() * 3;
      const x = r() * PX, y = r() * PX;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 20 + r() * 60, y + (r() - 0.5) * 10);
      g.stroke();
    }
    g.fillStyle = 'rgba(70,60,50,.2)'; // scuffed skirting band
    g.fillRect(0, PX * 0.94, PX, PX * 0.06);
  },
  brick(g, r) {
    fill(g, '#8d8577'); // mortar
    speck(g, r, 6000, 0.2);
    const rows = 8, bh = PX / rows, bw = PX / 4, m = 4;
    for (let y = 0; y < rows; y++) {
      for (let x = -1; x < 5; x++) {
        const ox = (y % 2) * (bw / 2);
        g.fillStyle = tint('#b0654a', 0.78 + r() * 0.32);
        g.fillRect(x * bw + ox + m, y * bh + m, bw - 2 * m, bh - 2 * m);
      }
    }
    blot(g, r, 90, 0.07, 20, 80);
    speck(g, r, 5000, 0.14);
  },
  wood(g, r) {
    fill(g, '#a57c4c');
    for (let i = 0; i < 240; i++) {
      const y0 = r() * PX, f = 0.004 + r() * 0.01, ph = r() * 7, am = 2 + r() * 8;
      g.strokeStyle = `rgba(${r() < 0.7 ? '70,42,18' : '230,200,150'},${0.05 + r() * 0.18})`;
      g.lineWidth = 0.6 + r() * 2.4;
      g.beginPath();
      for (let x = 0; x <= PX; x += 12) {
        const y = y0 + Math.sin(x * f + ph) * am;
        if (x) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const x = r() * PX, y = r() * PX, gr = g.createRadialGradient(x, y, 0, x, y, 14);
      gr.addColorStop(0, 'rgba(60,30,10,.75)'); // knots
      gr.addColorStop(1, 'rgba(60,30,10,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x, y, 24, 9, 0, 0, 7);
      g.fill();
    }
    speck(g, r, 2500, 0.08);
    g.fillStyle = 'rgba(40,25,10,.55)'; // sheet edge
    g.fillRect(0, 0, 4, PX);
  },
  crate(g, r) {
    PAINT.wood(g, r);
    const b = PX / 8;
    g.fillStyle = 'rgba(60,38,18,.7)'; // battens
    g.fillRect(0, 0, PX, b);
    g.fillRect(0, PX - b, PX, b);
    g.fillRect(0, 0, b, PX);
    g.fillRect(PX - b, 0, b, PX);
    g.save();
    g.translate(PX / 2, PX / 2);
    g.rotate(Math.PI / 4);
    g.fillRect(-PX * 0.7, -b / 2, PX * 1.4, b);
    g.restore();
  },
  metal(g, r) {
    fill(g, '#55606a');
    blot(g, r, 80, 0.07, 30, 100);
    speck(g, r, 6000, 0.16);
    g.strokeStyle = 'rgba(0,0,0,.45)';
    g.lineWidth = 5;
    g.strokeRect(PX * 0.12, PX * 0.08, PX * 0.76, PX * 0.38);
    g.strokeRect(PX * 0.12, PX * 0.54, PX * 0.76, PX * 0.38);
    g.strokeStyle = 'rgba(255,255,255,.14)';
    g.lineWidth = 2;
    g.strokeRect(PX * 0.12 + 4, PX * 0.08 + 4, PX * 0.76, PX * 0.38);
  },
  // Paper silhouette target in grey tones; the material colour (hostile orange, friendly blue) tints it.
  target(g, r) {
    fill(g, '#d8d2c4');
    speck(g, r, 3000, 0.1);
    g.strokeStyle = 'rgba(30,30,28,.55)';
    g.lineWidth = 3;
    for (const k of [0.1, 0.2, 0.3, 0.4]) {
      g.beginPath();
      g.arc(PX / 2, PX * 0.5, PX * k, 0, 7);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.8)';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.arc(PX * (0.42 + r() * 0.16), PX * (0.42 + r() * 0.16), 4, 0, 7);
      g.fill();
    }
    g.strokeStyle = 'rgba(0,0,0,.35)';
    g.lineWidth = 6;
    g.strokeRect(3, 3, PX - 6, PX - 6);
  },
};

export interface TexturePair {
  /** Colour map (sRGB). */
  map: THREE.CanvasTexture;
  /** Same picture read as height data, so linear. */
  bump: THREE.CanvasTexture;
}

const cache = new Map<PbrKind, TexturePair>();
/** Textures are drawn on first use and shared by every mesh and both look modes. */
export function textures(kind: PbrKind, tileMetres: number): TexturePair {
  let pair = cache.get(kind);
  if (pair) return pair;
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  PAINT[kind](c.getContext('2d')!, seeded(kind.length * 104729 + kind.charCodeAt(0) * 31));
  const map = new THREE.CanvasTexture(c);
  const bump = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  bump.colorSpace = THREE.NoColorSpace;
  // A target is one picture across its plate (default 0-1 UVs); everything else tiles by real-world size.
  const rep = kind === 'target' ? 1 : textureRepeat(PBR[kind].metres, tileMetres);
  for (const t of [map, bump]) {
    t.wrapS = t.wrapT = kind === 'target' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    t.anisotropy = 16; // clamped to what the GPU supports
  }
  cache.set(kind, (pair = { map, bump }));
  return pair;
}
