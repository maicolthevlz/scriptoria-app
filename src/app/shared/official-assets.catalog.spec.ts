import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { RewardDefinition } from '../domains/gamification/gamification.models';
import { OFFICIAL_ITEM_ASSETS, OFFICIAL_ITEM_ASSET_KEYS, officialAssetForReward } from './official-assets.catalog';

describe('official Scriptoria item assets', () => {
  it('ships all 20 SVG masters, transparent PNG exports and responsive WebP files', () => {
    expect(OFFICIAL_ITEM_ASSET_KEYS).toHaveLength(20);
    expect(Object.keys(OFFICIAL_ITEM_ASSETS)).toEqual([...OFFICIAL_ITEM_ASSET_KEYS]);
    for (const key of OFFICIAL_ITEM_ASSET_KEYS) {
      const master = resolve(process.cwd(), `src/assets/official/items/masters/${key}.svg`);
      const png = resolve(process.cwd(), `src/assets/official/items/exports/png/${key}.png`);
      expect(readFileSync(master, 'utf8')).toMatch(/^<svg/u);
      expect(existsSync(png), png).toBe(true);
      expect(readFileSync(png)[25], `${png} PNG color type`).toBe(6);
      for (const size of [96, 192]) {
        const webp = resolve(process.cwd(), `public/assets/scriptoria/official/items/${size}/${key}.webp`);
        expect(existsSync(webp), webp).toBe(true);
        expect(statSync(webp).size, webp).toBeLessThan(8_000);
      }
    }
  });

  it('maps reward kinds and special identities to their official visual', () => {
    const reward = (kind: RewardDefinition['kind'], extra: Partial<RewardDefinition> = {}): RewardDefinition => ({
      id: 'r', key: 'r', kind, name: 'Recompensa', description: '', icon: 'award', rarity: 'COMMON',
      unlockRule: 'DEFAULT', unlockValue: 0, unlockAchievementKey: null, config: {}, previewAssetKey: null,
      sortOrder: 0, origin: 'LEVEL', requirement: null, isPermanent: true, availableFrom: null, availableUntil: null,
      ...extra,
    });
    expect(officialAssetForReward(reward('THEME'))).toBe('theme-capsule');
    expect(officialAssetForReward(reward('PROFILE_BACKGROUND'))).toBe('background-capsule');
    expect(officialAssetForReward(reward('PROFILE_FRAME'))).toBe('frame-token');
    expect(officialAssetForReward(reward('BADGE', { origin: 'FOUNDER' }))).toBe('founder-badge');
    expect(officialAssetForReward(reward('BADGE', { unlockRule: 'LEGENDARY' }))).toBe('writer-legendary-badge');
    expect(officialAssetForReward(reward('MASCOT_ACCESSORY', { key: 'folio_revision_lens' }))).toBe('bookmark');
  });
});
