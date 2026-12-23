import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { VISUAL_ASSETS } from './visual-assets.catalog';

describe('VISUAL_ASSETS', () => {
  it('uses valid local public URLs for every configured illustration', () => {
    for (const asset of Object.values(VISUAL_ASSETS)) {
      expect(asset.url).toMatch(/^\/assets\/scriptoria\/[^/]+\.(?:webp|jpe?g)$/u);
      expect(asset.url).not.toContain('undefined');
      expect(
        existsSync(resolve(process.cwd(), 'public', asset.url.slice(1))),
        `Missing visual asset ${asset.url}`,
      ).toBe(true);
    }
  });

  it('declares stable intrinsic dimensions to avoid layout shifts', () => {
    for (const asset of Object.values(VISUAL_ASSETS)) {
      expect(asset.width).toBeGreaterThan(0);
      expect(asset.height).toBeGreaterThan(0);
      expect(asset.objectPosition.trim()).not.toBe('');
    }
  });
});
