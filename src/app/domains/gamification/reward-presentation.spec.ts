import { describe, expect, it } from 'vitest';
import { RewardDefinition } from './gamification.models';
import { inferRewardOrigin, rewardDuration, rewardRequirement } from './reward-presentation';

const reward = (patch: Partial<RewardDefinition> = {}): RewardDefinition => ({
  id: 'reward-id', key: 'frame_gold', kind: 'PROFILE_FRAME', name: 'Oro', description: '',
  icon: 'crown', rarity: 'EPIC', unlockRule: 'LEVEL', unlockValue: 20,
  unlockAchievementKey: null, config: {}, previewAssetKey: null, sortOrder: 1,
  origin: 'LEVEL', requirement: null, isPermanent: true, availableFrom: null, availableUntil: null,
  ...patch,
});

describe('reward presentation metadata', () => {
  it('preserves an explicit origin and infers legacy catalog rows', () => {
    expect(inferRewardOrigin({ origin: 'FOUNDER', key: 'badge_founder', unlockRule: 'DEFAULT' })).toBe('FOUNDER');
    expect(inferRewardOrigin({ key: 'theme_rewarded', unlockRule: 'REWARDED_ADS' })).toBe('REWARDED_AD');
    expect(inferRewardOrigin({ key: 'frame_gold', unlockRule: 'LEVEL' })).toBe('LEVEL');
  });

  it('shows the real requirement and permanence', () => {
    expect(rewardRequirement(reward())).toBe('Nivel 20 requerido');
    expect(rewardRequirement(reward({ origin: 'FOUNDER', unlockRule: 'DEFAULT' }))).toBe('Exclusivo Fundador');
    expect(rewardDuration(reward())).toBe('Permanente');
    expect(rewardDuration(reward(), { userId: 'u', rewardId: 'r', unlockedAt: '2026-08-30', expiresAt: '2026-09-01' }))
      .toContain('Temporal');
  });
});
