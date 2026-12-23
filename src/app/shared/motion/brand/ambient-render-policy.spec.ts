import { describe, expect, it } from 'vitest';

import { AmbientDeviceProfile, resolveAmbientRenderQuality } from './ambient-render-policy';

const desktop: AmbientDeviceProfile = {
  viewportWidth: 1440,
  hardwareConcurrency: 12,
  deviceMemoryGb: 16,
  coarsePointer: false,
  devicePixelRatio: 1,
};

describe('ambient render policy', () => {
  it('keeps high quality on a capable desktop', () => {
    expect(resolveAmbientRenderQuality('high', desktop)).toBe('high');
  });

  it('caps a normal mobile device at the balanced budget', () => {
    expect(resolveAmbientRenderQuality('high', {
      ...desktop,
      viewportWidth: 780,
      coarsePointer: true,
    })).toBe('balanced');
  });

  it('uses the economy budget on constrained hardware', () => {
    expect(resolveAmbientRenderQuality('high', {
      ...desktop,
      hardwareConcurrency: 4,
      deviceMemoryGb: 4,
    })).toBe('economy');
  });

  it('never raises the explicit user preference', () => {
    expect(resolveAmbientRenderQuality('economy', desktop)).toBe('economy');
  });
});
