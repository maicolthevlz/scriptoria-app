import { describe, expect, it } from 'vitest';
import { canUploadCharacterImage, remainingCharacterImageSlots } from './character-media-quota';

describe('character media quota', () => {
  it('keeps the first six character images free for a project', () => {
    expect(canUploadCharacterImage({ usedCount: 5, freeLimit: 6, rewardedSlotsRemaining: 0, unlimited: false })).toBe(true);
    expect(canUploadCharacterImage({ usedCount: 6, freeLimit: 6, rewardedSlotsRemaining: 0, unlimited: false })).toBe(false);
  });

  it('only reopens a slot from a server-calculated rewarded balance', () => {
    const allowance = { usedCount: 6, freeLimit: 6, rewardedSlotsRemaining: 2, unlimited: false } as const;
    expect(canUploadCharacterImage(allowance)).toBe(true);
    expect(remainingCharacterImageSlots(allowance)).toBe(2);
    expect(canUploadCharacterImage({ ...allowance, usedCount: 8, rewardedSlotsRemaining: 1 })).toBe(true);
  });

  it('does not show a finite gate for supporter media freedom', () => {
    expect(remainingCharacterImageSlots({ usedCount: 120, freeLimit: 6, rewardedSlotsRemaining: 0, unlimited: true })).toBeNull();
  });
});
