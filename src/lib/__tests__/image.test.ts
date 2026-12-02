import { describe, expect, it } from 'vitest';
import { fitWidth, planCrop } from '../image';
import { mediaThumbPath } from '../mediaPaths';

describe('image planning', () => {
  it('crops a wide picture to a centred 4:5 portrait', () => {
    expect(planCrop(4000, 3000, 4 / 5)).toEqual({ sx: 800, sy: 0, sw: 2400, sh: 3000 });
  });

  it('crops a tall picture to a centred 4:5 portrait', () => {
    expect(planCrop(1000, 2000, 4 / 5)).toEqual({ sx: 0, sy: 375, sw: 1000, sh: 1250 });
  });

  it('keeps a picture that already has the shape, and keeps any shape when no aspect is wanted', () => {
    expect(planCrop(800, 1000, 4 / 5)).toEqual({ sx: 0, sy: 0, sw: 800, sh: 1000 });
    expect(planCrop(640, 480, null)).toEqual({ sx: 0, sy: 0, sw: 640, sh: 480 });
  });

  it('only ever shrinks', () => {
    expect(fitWidth(2400, 3000, 800)).toEqual({ w: 800, h: 1000 });
    expect(fitWidth(300, 375, 800)).toEqual({ w: 300, h: 375 });
    expect(fitWidth(5000, 1, 800).h).toBeGreaterThanOrEqual(1);
  });
});

describe('media paths', () => {
  it('the small version sits next to the big one', () => {
    expect(mediaThumbPath('p1/photo-ab12.jpg')).toBe('p1/photo-ab12-s.jpg');
    expect(mediaThumbPath('p1/photo-ab12.png')).toBe('p1/photo-ab12-s.png');
  });
});
