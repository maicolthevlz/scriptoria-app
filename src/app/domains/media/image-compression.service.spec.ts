import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IMAGE_COMPRESSION,
  calculateContainedDimensions,
  resolveCompressionOptions,
} from './image-compression.service';

describe('image compression calculations', () => {
  it('reduces a large image while preserving its aspect ratio', () => {
    expect(calculateContainedDimensions(4000, 2000, 2000, 2000))
      .toEqual({ width: 2000, height: 1000, resized: true });
  });

  it('never enlarges an image that already fits', () => {
    expect(calculateContainedDimensions(800, 600, 2048, 2048))
      .toEqual({ width: 800, height: 600, resized: false });
  });

  it('uses safe defaults and rejects invalid quality', () => {
    expect(resolveCompressionOptions()).toEqual(DEFAULT_IMAGE_COMPRESSION);
    expect(resolveCompressionOptions({ maxWidth: 1200 })).toMatchObject({ maxWidth: 1200, maxHeight: 2048 });
    expect(() => resolveCompressionOptions({ quality: 0 })).toThrow(/calidad/i);
  });
});
