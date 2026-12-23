import { describe, expect, it } from 'vitest';

import type {
  EquippedRewards,
  RewardDefinition,
  RewardKind,
  RewardLibrary,
} from '../domains/gamification/gamification.models';
import {
  unlockCompleteLocalCatalog,
  withLocalTestRewardEquipped,
} from './local-ecosystem-test.service';

const equipped: EquippedRewards = {
  userId: 'user-a',
  themeId: 'theme-before',
  writerStyleId: null,
  profileFrameId: null,
  profileBackgroundId: null,
  badgeId: null,
  iconId: null,
  fontId: null,
  updatedAt: '2026-09-01T00:00:00.000Z',
};

function reward(id: string, kind: RewardKind): RewardDefinition {
  return {
    id,
    key: id,
    kind,
    name: id,
    description: '',
    icon: 'sparkles',
    rarity: 'COMMON',
    unlockRule: 'LEVEL',
    unlockValue: 50,
    unlockAchievementKey: null,
    config: { token: id },
    previewAssetKey: null,
    sortOrder: 0,
    origin: 'LEVEL',
    requirement: null,
    isPermanent: true,
    availableFrom: null,
    availableUntil: null,
  };
}

describe('local ecosystem test sandbox', () => {
  it('unlocks every active definition without creating temporary expirations', () => {
    const definitions = [reward('theme-a', 'THEME'), reward('frame-a', 'PROFILE_FRAME')];
    const library: RewardLibrary = { definitions, unlocked: [], equipped };
    const result = unlockCompleteLocalCatalog(
      library,
      'user-a',
      '2026-09-06T00:00:00.000Z',
      equipped,
    );

    expect(result.unlocked.map(item => item.rewardId)).toEqual(['theme-a', 'frame-a']);
    expect(result.unlocked.every(item => item.expiresAt === null)).toBe(true);
    expect(result.equipped.themeId).toBe('theme-before');
  });

  it('replaces a stale catalog rather than retaining definitions absent from the refresh', () => {
    const refreshed = unlockCompleteLocalCatalog(
      { definitions: [reward('mascot_luma_crown_rare', 'MASCOT_ACCESSORY')], unlocked: [], equipped },
      'user-a',
      '2026-09-06T00:00:00.000Z',
      equipped,
    );

    expect(refreshed.definitions.map(definition => definition.id)).toEqual(['mascot_luma_crown_rare']);
    expect(refreshed.unlocked.map(item => item.rewardId)).toEqual(['mascot_luma_crown_rare']);
  });

  it.each([
    ['THEME', 'themeId'],
    ['WRITER_STYLE', 'writerStyleId'],
    ['PROFILE_FRAME', 'profileFrameId'],
    ['PROFILE_BACKGROUND', 'profileBackgroundId'],
    ['BADGE', 'badgeId'],
    ['ICON', 'iconId'],
    ['FONT', 'fontId'],
  ] as const)('persists the %s loadout slot locally', (kind, slot) => {
    const result = withLocalTestRewardEquipped(
      equipped,
      kind,
      `${kind.toLowerCase()}-test`,
      'user-a',
      '2026-09-06T01:00:00.000Z',
    );

    expect(result[slot]).toBe(`${kind.toLowerCase()}-test`);
    if (kind !== 'THEME') expect(result.themeId).toBe('theme-before');
  });
});
