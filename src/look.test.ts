import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { lookSettings, parseLook, pickMaterial, textureRepeat, toggleLook } from './look';
import { PBR } from './textures';
import { TILE_METRES, boxGeo } from './surfaces';

describe('look mode', () => {
  it('toggles between realistic and toon and back', () => {
    expect(toggleLook('realistic')).toBe('toon');
    expect(toggleLook(toggleLook('realistic'))).toBe('realistic');
  });

  it('defaults to realistic unless toon was saved', () => {
    expect(parseLook(null)).toBe('realistic');
    expect(parseLook('garbage')).toBe('realistic');
    expect(parseLook('toon')).toBe('toon');
  });

  it('realistic = filmic tone mapping, env light, no ink; toon = none of those', () => {
    const r = lookSettings('realistic');
    expect(r.toneMapping).toBe(THREE.ACESFilmicToneMapping);
    expect(r.exposure).toBe(0.8);
    expect(r.environment).toBeGreaterThan(0);
    expect(r.outlines).toBe(false);
    expect(r.hemi.world).toBeLessThan(0.3); // low fill: the env map and sun do the work
    const t = lookSettings('toon');
    expect(t.toneMapping).toBe(THREE.NoToneMapping);
    expect(t.environment).toBe(0);
    expect(t.outlines).toBe(true);
  });

  it('shows the toon material in toon mode and the PBR one otherwise', () => {
    expect(pickMaterial('toon', 'T', 'P')).toBe('T');
    expect(pickMaterial('realistic', 'T', 'P')).toBe('P');
  });
});

describe('world-scale texturing', () => {
  it('rescales the repeat so a tile covers its real-world size', () => {
    expect(textureRepeat(2, 2)).toBe(1);
    expect(textureRepeat(1, 2)).toBe(2); // half-metre-wide texture repeats twice per UV unit
  });

  it('gives every surface the same texel density on boxes of different sizes', () => {
    // metres of wall covered by one texture repeat, measured on a small crate and a long wall
    const metresPerRepeat = (w: number, h: number, d: number, metres: number) => {
      const uv = boxGeo(w, h, d).attributes.uv;
      const front = [16, 17, 18, 19].map((i) => uv.getX(i)); // +z face, spans w metres
      const uvSpan = Math.max(...front) - Math.min(...front);
      return w / (uvSpan * textureRepeat(metres, TILE_METRES));
    };
    for (const spec of Object.values(PBR).filter((p) => p.metres !== 1)) {
      expect(metresPerRepeat(1, 1, 1, spec.metres)).toBeCloseTo(spec.metres);
      expect(metresPerRepeat(40, 5, 0.5, spec.metres)).toBeCloseTo(spec.metres);
    }
  });
});
