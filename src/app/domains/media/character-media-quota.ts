/** Server-calculated quota for images attached to entities of type CHARACTER. */
export interface CharacterImageAllowance {
  readonly usedCount: number;
  readonly freeLimit: number;
  readonly rewardedSlotsRemaining: number;
  readonly unlimited: boolean;
}

export function canUploadCharacterImage(allowance: CharacterImageAllowance): boolean {
  // Rewarded slots are decremented by the database trigger as they are spent,
  // so they are a remaining balance, not an extra permanent limit.
  return allowance.unlimited || allowance.usedCount < allowance.freeLimit || allowance.rewardedSlotsRemaining > 0;
}

export function remainingCharacterImageSlots(allowance: CharacterImageAllowance): number | null {
  if (allowance.unlimited) return null;
  return Math.max(0, allowance.freeLimit - allowance.usedCount) + allowance.rewardedSlotsRemaining;
}
