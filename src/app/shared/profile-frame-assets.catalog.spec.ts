import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { PROFILE_FRAME_ASSETS, profileFrameAssetForReward } from './profile-frame-assets.catalog';

describe('PROFILE_FRAME_ASSETS', () => {
  it('registers the base and seasonal transparent frame files', () => {
    expect(PROFILE_FRAME_ASSETS).toHaveLength(28);
    for (const asset of PROFILE_FRAME_ASSETS) {
      expect(asset.src).toMatch(/^\/assets\/scriptoria\/(profile-frames\/[^/]+\/[^/]+|halloween\/frames\/[^/]+)\.webp$/u);
      expect(existsSync(resolve(process.cwd(), 'public', asset.src.slice(1)))).toBe(true);
    }
  });

  it('maps existing reward tokens to a real frame', () => {
    expect(profileFrameAssetForReward('ink')?.id).toBe('aro-de-tinta');
    expect(profileFrameAssetForReward('constellation')?.id).toBe('constelacion-de-archivo');
    expect(profileFrameAssetForReward('frame_gold')?.id).toBe('corona-del-manuscrito');
  });

  it('keeps the public manifest in sync with the typed catalog', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/assets/scriptoria/profile-frames/manifest.json'), 'utf8')) as { assets: unknown[] };
    expect(manifest.assets).toHaveLength(PROFILE_FRAME_ASSETS.length);
  });
});
