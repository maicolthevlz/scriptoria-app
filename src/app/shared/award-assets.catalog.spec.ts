import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_ASSETS, ACHIEVEMENT_FALLBACK_ASSET } from './achievement-assets.catalog';
import { WRITER_ASSETS, WRITER_FALLBACK_ASSET } from './writer-assets.catalog';
import { BADGE_ASSETS } from './badge-assets.catalog';
import achievementManifest from '../../../public/assets/scriptoria/achievements/manifest.json';
import writerManifest from '../../../public/assets/scriptoria/writers/manifest.json';
import badgeManifest from '../../../public/assets/scriptoria/badges/manifest.json';

const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function publicAssetPath(src: string): string {
  return resolve(process.cwd(), 'public', src.replace(/^\/assets\//, 'assets/'));
}

describe('Writer and achievement image catalogs', () => {
  it('ships a valid PNG for every achievement and its fallback', () => {
    const sources = [...ACHIEVEMENT_ASSETS.map(asset => asset.src), ACHIEVEMENT_FALLBACK_ASSET];
    for (const src of sources) {
      const path = publicAssetPath(src);
      expect(existsSync(path), src).toBe(true);
      expect(readFileSync(path).subarray(0, 8), src).toEqual(pngSignature);
    }
  });

  it('ships a valid PNG for every writer title and its fallback', () => {
    const sources = [...WRITER_ASSETS.map(asset => asset.src), WRITER_FALLBACK_ASSET];
    for (const src of sources) {
      const path = publicAssetPath(src);
      expect(existsSync(path), src).toBe(true);
      expect(readFileSync(path).subarray(0, 8), src).toEqual(pngSignature);
    }
  });

  it('keeps generated manifests in lockstep with the runtime catalogs', () => {
    expect(writerManifest.writers.map(asset => asset.key)).toEqual(WRITER_ASSETS.map(asset => asset.key));
    expect(writerManifest.writers.map(asset => asset.src)).toEqual(WRITER_ASSETS.map(asset => asset.src));
    expect(achievementManifest.achievements.map(asset => asset.key)).toEqual(ACHIEVEMENT_ASSETS.map(asset => asset.key));
    expect(achievementManifest.achievements.map(asset => asset.src)).toEqual(ACHIEVEMENT_ASSETS.map(asset => asset.src));
    expect(badgeManifest.badges.map(asset => asset.key)).toEqual(BADGE_ASSETS.map(asset => asset.key));
    expect(badgeManifest.badges.map(asset => asset.src)).toEqual(BADGE_ASSETS.map(asset => asset.src));
  });

  it('keeps PNG delivery images within the mobile display bound', async () => {
    const sources = [
      ...ACHIEVEMENT_ASSETS.map(asset => asset.src),
      ...WRITER_ASSETS.map(asset => asset.src),
      ...BADGE_ASSETS.map(asset => asset.src),
    ];
    for (const src of sources) {
      const image = await sharp(publicAssetPath(src)).metadata();
      expect(image.width, src).toBeLessThanOrEqual(512);
      expect(image.height, src).toBeLessThanOrEqual(512);
    }
  });
});
