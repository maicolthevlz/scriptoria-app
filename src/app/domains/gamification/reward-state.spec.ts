import { describe, expect, it } from 'vitest';

import { RewardDefinition, UserReward } from './gamification.models';
import { rewardIsActive, rewardVaultState } from './reward-state';

const now = Date.parse('2026-09-01T12:00:00Z');
const reward: RewardDefinition = {
  id: 'reward-1', key: 'ink', kind: 'THEME', name: 'Tinta', description: '', icon: 'palette',
  rarity: 'RARE', unlockRule: 'LEVEL', unlockValue: 10, unlockAchievementKey: null,
  config: {}, previewAssetKey: null, sortOrder: 1, origin: 'LEVEL', requirement: null,
  isPermanent: true, availableFrom: null, availableUntil: null,
};

function owned(overrides: Partial<UserReward> = {}): UserReward {
  return {
    userId: 'user-1', rewardId: reward.id, unlockedAt: '2026-08-01T12:00:00Z',
    expiresAt: null, reward, ...overrides,
  };
}

describe('reward vault states', () => {
  it('locks rewards which are not owned or already expired', () => {
    expect(rewardVaultState(reward, null, false, now)).toBe('LOCKED');
    expect(rewardVaultState(reward, owned({ expiresAt: '2026-09-01T11:59:59Z' }), false, now)).toBe('LOCKED');
  });

  it('distinguishes new, unlocked and equipped permanent rewards', () => {
    const purchased=owned({acquisition:{method:'TINTA',price:200,at:'2026-08-01T12:00:00Z'}});
    expect(rewardVaultState(reward,purchased,false,now)).toBe('PURCHASED');
    expect(rewardVaultState(reward,purchased,true,now)).toBe('EQUIPPED');
    expect(rewardVaultState(reward, owned({ unlockedAt: '2026-08-31T12:00:00Z' }), false, now)).toBe('NEW');
    expect(rewardVaultState(reward, owned(), false, now)).toBe('UNLOCKED');
    expect(rewardVaultState(reward, owned(), true, now)).toBe('EQUIPPED');
  });

  it('marks a live timed grant as temporary', () => {
    const timed = owned({ expiresAt: '2026-09-01T23:59:59Z' });
    expect(rewardIsActive(timed, now)).toBe(true);
    expect(rewardVaultState(reward, timed, false, now)).toBe('TEMPORARY');
  });

  it('retains an acquired permanent portrait after its acquisition event ends', () => {
    const portrait={...reward,kind:'ICON' as const,availableUntil:'2026-08-20T00:00:00Z'};
    expect(rewardVaultState(portrait,owned(),false,now)).toBe('UNLOCKED');
    expect(rewardVaultState(portrait,null,false,now)).toBe('LOCKED');
    expect(rewardVaultState(portrait,owned({expiresAt:'2026-08-20T00:00:00Z'}),false,now)).toBe('LOCKED');
    expect(rewardVaultState({...portrait,kind:'THEME'},owned(),false,now)).toBe('LOCKED');
  });
});
