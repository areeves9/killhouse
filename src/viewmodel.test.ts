import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { hullGeometry } from './viewmodel';

describe('hullGeometry', () => {
  it('welds hard edges so the pushed-out outline has no cracks at corners', () => {
    // A box has 24 vertices (4 per face, split normals). Pushing those along their face normals
    // tears the hull open at every edge; welded, there are 8 corners pointing diagonally outward.
    const hull = hullGeometry(new THREE.BoxGeometry(1, 1, 1));
    const pos = hull.attributes.position;
    const nrm = hull.attributes.normal;
    expect(pos.count).toBe(8);
    for (let i = 0; i < pos.count; i++) {
      for (const axis of [0, 1, 2] as const) {
        expect(Math.sign(nrm.getComponent(i, axis))).toBe(Math.sign(pos.getComponent(i, axis)));
      }
    }
  });
});
