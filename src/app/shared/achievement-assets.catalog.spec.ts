import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_ASSETS, achievementAssetForKey } from './achievement-assets.catalog';

describe('achievement asset catalog', () => {
  it('covers every seeded achievement exactly once', () => {
    expect(ACHIEVEMENT_ASSETS).toHaveLength(58);
    expect(new Set(ACHIEVEMENT_ASSETS.map(asset => asset.key)).size).toBe(58);
    expect(ACHIEVEMENT_ASSETS.every(asset => asset.src.endsWith(`/${asset.key}.png`))).toBe(true);
  });

  it('resolves real and unknown keys without throwing', () => {
    expect(achievementAssetForKey('words_100')?.label).toBe('Primeras palabras');
    expect(achievementAssetForKey('missing_achievement')).toBeNull();
  });
});
