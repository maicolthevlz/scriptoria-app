import { AdPlacement, REWARDED_PLACEMENTS } from './entitlements.models';

export interface AdRuntimePolicy {
  readonly enabled: boolean;
  readonly bannersEnabled: boolean;
  readonly interstitialsEnabled: boolean;
  readonly rewardedEnabled: boolean;
  readonly interstitialCooldownSeconds: number;
  readonly maxInterstitialsPerSession: number;
  readonly bannerPlacements: readonly AdPlacement[];
  readonly interstitialPlacements: readonly AdPlacement[];
  readonly rewardedPlacements: readonly string[];
}

/**
 * The checked-in policy is the conservative one; `ad_runtime_config` can widen
 * or narrow it at runtime without a release.
 *
 * Automatic interstitials are capped at one per session and at least 24 hours
 * apart. The fullscreen coordinator also excludes critical flows and keeps
 * a cooldown between formats.
 */
export const DEFAULT_AD_RUNTIME_POLICY: AdRuntimePolicy = {
  enabled: true,
  bannersEnabled: true,
  interstitialsEnabled: true,
  rewardedEnabled: true,
  interstitialCooldownSeconds: 24 * 60 * 60,
  maxInterstitialsPerSession: 1,
  bannerPlacements: [
    'HOME_NATIVE',
    'LIBRARY_NATIVE',
    'VAULT_NATIVE',
    'STATS_NATIVE',
    'ACHIEVEMENTS_NATIVE',
    'IDEAS_NATIVE',
    'SEARCH_NATIVE',
    'ARCHIVE_NATIVE',
  ],
  interstitialPlacements: [
    'SESSION_END_INTERSTITIAL',
    'PROJECT_CREATED_INTERSTITIAL',
    'CHAPTER_COMPLETED_INTERSTITIAL',
  ],
  rewardedPlacements: [...REWARDED_PLACEMENTS],
};

export function normalizeAdRuntimePolicy(value: Record<string, unknown>): AdRuntimePolicy {
  return {
    enabled: booleanValue(value['enabled'], DEFAULT_AD_RUNTIME_POLICY.enabled),
    bannersEnabled: booleanValue(value['banners_enabled'], DEFAULT_AD_RUNTIME_POLICY.bannersEnabled),
    interstitialsEnabled: booleanValue(value['interstitials_enabled'], DEFAULT_AD_RUNTIME_POLICY.interstitialsEnabled),
    rewardedEnabled: booleanValue(value['rewarded_enabled'], DEFAULT_AD_RUNTIME_POLICY.rewardedEnabled),
    interstitialCooldownSeconds: boundedInteger(
      value['interstitial_cooldown_seconds'],
      DEFAULT_AD_RUNTIME_POLICY.interstitialCooldownSeconds,
      60,
      24 * 60 * 60,
    ),
    maxInterstitialsPerSession: boundedInteger(
      value['max_interstitials_per_session'],
      DEFAULT_AD_RUNTIME_POLICY.maxInterstitialsPerSession,
      0,
      10,
    ),
    bannerPlacements: adPlacements(value['banner_placements'], DEFAULT_AD_RUNTIME_POLICY.bannerPlacements),
    interstitialPlacements: adPlacements(value['interstitial_placements'], DEFAULT_AD_RUNTIME_POLICY.interstitialPlacements),
    rewardedPlacements: stringList(value['rewarded_placements'], DEFAULT_AD_RUNTIME_POLICY.rewardedPlacements),
  };
}

export function interstitialEligible(
  policy: AdRuntimePolicy,
  placement: AdPlacement,
  shownThisSession: number,
  lastShownAt: number | null,
  now = Date.now(),
): boolean {
  return policy.enabled
    && policy.interstitialsEnabled
    && policy.interstitialPlacements.includes(placement)
    && shownThisSession < policy.maxInterstitialsPerSession
    && (lastShownAt === null || now - lastShownAt >= policy.interstitialCooldownSeconds * 1000);
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function boundedInteger(value: unknown, fallback: number, minimum: number, maximum: number): number {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? Math.min(maximum, Math.max(minimum, Math.floor(numeric)))
    : fallback;
}

function adPlacements(value: unknown, fallback: readonly AdPlacement[]): readonly AdPlacement[] {
  const accepted: readonly AdPlacement[] = fallback;
  if (!Array.isArray(value)) return fallback;
  return value.filter((item): item is AdPlacement =>
    typeof item === 'string' && accepted.includes(item as AdPlacement));
}

function stringList(value: unknown, fallback: readonly string[]): readonly string[] {
  if (!Array.isArray(value)) return fallback;
  return value.filter((item): item is string => typeof item === 'string' && item.length <= 100);
}
