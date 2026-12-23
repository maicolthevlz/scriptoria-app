import { describe, expect, it } from 'vitest';

import { RewardDefinition } from '../gamification/gamification.models';
import {
  accessoryInkPrice,
  mascotForReward,
  mascotStageLabel,
  withMascotEquipmentSlot,
} from './mascot.models';

function accessory(overrides: Partial<RewardDefinition> = {}): RewardDefinition {
  return {
    id: 'reward-1', key: 'mascot_luma_quill_ribbon', kind: 'MASCOT_ACCESSORY',
    name: 'Lazo', description: '', icon: 'feather', rarity: 'COMMON',
    unlockRule: 'TINTA', unlockValue: 120, unlockAchievementKey: null,
    config: { mascot: 'LUMA', ink_price: 120 }, previewAssetKey: null,
    sortOrder: 1, origin: 'EVENT', requirement: '120 Tinta', isPermanent: true,
    availableFrom: null, availableUntil: null, ...overrides,
  };
}

describe('mascot reward mapping', () => {
  it('maps only known companions and reads a positive server price', () => {
    expect(mascotForReward(accessory())).toBe('LUMA');
    expect(accessoryInkPrice(accessory())).toBe(120);
    expect(mascotForReward(accessory({ config: { mascot: 'UNKNOWN' } }))).toBeNull();
  });

  it('falls back to the unlock value for Tinta catalogue rows', () => {
    expect(accessoryInkPrice(accessory({ config: {}, unlockValue: 320 }))).toBe(320);
  });
});

describe('mascot stages', () => {
  const base = {
    userId: 'u', mascotKey: 'FOLIO' as const, nickname: null, equippedAccessories: [], equippedAccessoryId: null,
    unlockedAt: null, updatedAt: '2026-09-02T00:00:00Z', affinity: 0,
  };

  it('keeps eggs and evolved companions semantically distinct', () => {
    expect(mascotStageLabel({ ...base, state: 'EGG', stage: 0 })).toBe('En su huevo');
    expect(mascotStageLabel({ ...base, state: 'HATCHED', stage: 3 })).toBe('Guardián del Taller');
  });
});

describe('mascot loadout slots', () => {
  it('replaces and removes only the requested slot', () => {
    const starting = [
      { slot: 'HEAD' as const, rewardId: 'crown' },
      { slot: 'NECK' as const, rewardId: 'scarf' },
      { slot: 'BODY' as const, rewardId: 'vest' },
      { slot: 'AURA' as const, rewardId: 'aura' },
    ];
    const changed = withMascotEquipmentSlot(starting, 'HEAD', 'hat');
    expect(changed).toEqual([
      { slot: 'NECK', rewardId: 'scarf' },
      { slot: 'BODY', rewardId: 'vest' },
      { slot: 'AURA', rewardId: 'aura' },
      { slot: 'HEAD', rewardId: 'hat' },
    ]);
    expect(withMascotEquipmentSlot(changed, 'NECK', null)).toEqual([
      { slot: 'BODY', rewardId: 'vest' },
      { slot: 'AURA', rewardId: 'aura' },
      { slot: 'HEAD', rewardId: 'hat' },
    ]);
  });
});
