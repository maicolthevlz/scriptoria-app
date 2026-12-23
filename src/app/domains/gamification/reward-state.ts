import { RewardDefinition, UserReward } from './gamification.models';

export type RewardVaultState = 'LOCKED' | 'NEW' | 'UNLOCKED' | 'EQUIPPED' | 'TEMPORARY' | 'PURCHASED';

const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function rewardIsActive(owned: UserReward | null | undefined, now = Date.now()): boolean {
  if (!owned) return false;
  if (!owned.expiresAt) return true;
  const expiry = Date.parse(owned.expiresAt);
  return Number.isFinite(expiry) && expiry > now;
}

export function rewardDefinitionIsAvailable(reward: RewardDefinition, now = Date.now(), owned?: UserReward | null): boolean {
  // The event window limits acquisition. A verified permanent portrait already
  // acquired remains usable; historical temporary grants retain their expiry.
  if (reward.kind === 'ICON' && reward.isPermanent && owned && !owned.expiresAt && rewardIsActive(owned, now)) return true;
  const availableFrom = reward.availableFrom ? Date.parse(reward.availableFrom) : NaN;
  const availableUntil = reward.availableUntil ? Date.parse(reward.availableUntil) : NaN;
  return (!Number.isFinite(availableFrom) || availableFrom <= now)
    && (!Number.isFinite(availableUntil) || availableUntil > now);
}

export function rewardVaultState(
  reward: RewardDefinition,
  owned: UserReward | null | undefined,
  equipped: boolean,
  now = Date.now(),
): RewardVaultState {
  if (!rewardDefinitionIsAvailable(reward, now, owned) || !rewardIsActive(owned, now)) return 'LOCKED';
  if (equipped) return 'EQUIPPED';
  if (owned?.expiresAt || !reward.isPermanent) return 'TEMPORARY';
  if (owned?.acquisition?.method==='TINTA') return 'PURCHASED';

  const unlockedAt = Date.parse(owned?.unlockedAt ?? '');
  if (Number.isFinite(unlockedAt) && now - unlockedAt <= NEW_WINDOW_MS) return 'NEW';
  return 'UNLOCKED';
}

export function rewardStateLabel(state: RewardVaultState): string {
  const labels: Readonly<Record<RewardVaultState, string>> = {
    LOCKED: 'Bloqueada',
    NEW: 'Nueva',
    UNLOCKED: 'Desbloqueada',
    EQUIPPED: 'Equipada',
    TEMPORARY: 'Temporal',
    PURCHASED: 'Comprada con Tinta',
  };
  return labels[state];
}
