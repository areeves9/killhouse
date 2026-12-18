import { describe, expect, it } from 'vitest';
import { fitToBox, type Bounds } from './props';

/** Where `fit` sends a model-space point. */
const apply = (fit: ReturnType<typeof fitToBox>, p: number[]) => p.map((v, i) => v * fit.scale[i] + fit.position[i]);

describe('fitToBox', () => {
  it('maps an off-centre model exactly onto a box of a different shape, corner to corner', () => {
    const model: Bounds = { min: [1, 2, 3], max: [3, 3, 7] };
    const box: Bounds = { min: [0, 0, 0], max: [4, 3, 2] };
    const fit = fitToBox(model, box);
    apply(fit, model.min).forEach((v, i) => expect(v).toBeCloseTo(box.min[i]));
    apply(fit, model.max).forEach((v, i) => expect(v).toBeCloseTo(box.max[i]));
  });

  it('places the 1.2 m crate model (origin at its bottom centre) unscaled on a 1.2 m level crate', () => {
    const fit = fitToBox({ min: [-0.6, 0, -0.6], max: [0.6, 1.2, 0.6] }, { min: [-4.5, 0, -10], max: [-3.3, 1.2, -8.8] });
    fit.scale.forEach((s) => expect(s).toBeCloseTo(1));
    [-3.9, 0, -9.4].forEach((v, i) => expect(fit.position[i]).toBeCloseTo(v));
  });
});
