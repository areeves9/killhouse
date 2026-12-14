import { describe, expect, it } from 'vitest';
import { TILE_METRES, boxGeo } from './surfaces';

describe('boxGeo', () => {
  it('tiles textures by metres on every face instead of stretching them', () => {
    const [w, h, d] = [6, 3, 0.5];
    const uv = boxGeo(w, h, d).attributes.uv;
    // Face order: +x −x +y −y +z −z; each face's UVs span its own size in metres.
    const expected = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) {
      const us = [0, 1, 2, 3].map((v) => uv.getX(f * 4 + v));
      const vs = [0, 1, 2, 3].map((v) => uv.getY(f * 4 + v));
      expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(expected[f][0] / TILE_METRES);
      expect(Math.max(...vs) - Math.min(...vs)).toBeCloseTo(expected[f][1] / TILE_METRES);
    }
  });
});
