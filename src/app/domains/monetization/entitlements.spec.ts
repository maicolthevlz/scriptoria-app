import { describe, expect, it } from 'vitest';
import { DEFAULT_MONETIZATION_CONFIG, resolveMonetizationConfig } from './monetization.config';
import {
  AppliedReward,
  canUseCachedEntitlements,
  Subscription,
  canShowInterstitial,
  isSupporter,
  resolveEntitlements,
  resolveImageSlots,
  shouldRequestAds,
} from './entitlements.models';
import { NO_REWARD, NoopAdsPort, resolveAdsConfig } from './ads.port';

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const CONFIG = DEFAULT_MONETIZATION_CONFIG;
const sub = (patch: Partial<Subscription>): Subscription =>
  ({ status: 'ACTIVE', currentPeriodEnd: NOW + 30 * 24 * HOUR, ...patch });

describe('resolveEntitlements', () => {
  it('grants nothing without a subscription', () => {
    expect(resolveEntitlements(null, [], NOW).size).toBe(0);
    expect(isSupporter(null, NOW)).toBe(false);
  });

  it('grants the full set while active', () => {
    const granted = resolveEntitlements(sub({ status: 'ACTIVE' }), [], NOW);
    expect(granted.has('ADS_FREE')).toBe(true);
    expect(granted.has('WRITING_INTELLIGENCE_FULL')).toBe(true);
    expect(granted.has('SUPPORTER_BADGE')).toBe(true);
    expect(granted.has('PREMIUM_FILE_STORAGE')).toBe(true);
  });

  it('keeps access during the grace period', () => {
    // The charge failed but the store is still retrying: cutting someone off
    // for their bank's problem is the worst way to lose them.
    expect(isSupporter(sub({ status: 'GRACE_PERIOD' }), NOW)).toBe(true);
  });

  it('keeps a canceled subscription until the paid period ends', () => {
    expect(isSupporter(sub({ status: 'CANCELED', currentPeriodEnd: NOW + HOUR }), NOW)).toBe(true);
    expect(isSupporter(sub({ status: 'CANCELED', currentPeriodEnd: NOW - HOUR }), NOW)).toBe(false);
  });

  it('grants nothing while expired, failed or pending', () => {
    for (const status of ['EXPIRED', 'PAYMENT_FAILED', 'PENDING'] as const) {
      expect(resolveEntitlements(sub({ status }), [], NOW).size).toBe(0);
    }
  });

  it('honours a temporary grant and drops it once expired', () => {
    const live = [{ entitlement: 'SUPPORTER_THEMES' as const, expiresAt: NOW + HOUR }];
    const dead = [{ entitlement: 'SUPPORTER_THEMES' as const, expiresAt: NOW - 1 }];
    expect(resolveEntitlements(null, live, NOW).has('SUPPORTER_THEMES')).toBe(true);
    expect(resolveEntitlements(null, dead, NOW).has('SUPPORTER_THEMES')).toBe(false);
  });

  it('a temporary theme never turns someone into a supporter', () => {
    const granted = resolveEntitlements(
      null, [{ entitlement: 'SUPPORTER_THEMES', expiresAt: NOW + HOUR }], NOW);
    expect(granted.has('ADS_FREE')).toBe(false);
    expect(granted.has('SUPPORTER_BADGE')).toBe(false);
  });
});

describe('cached entitlement window', () => {
  it('keeps a verified snapshot only for the configured offline grace period', () => {
    const verifiedAt = NOW - 71 * HOUR;
    expect(canUseCachedEntitlements(verifiedAt, CONFIG, NOW)).toBe(true);
    expect(canUseCachedEntitlements(NOW - 73 * HOUR, CONFIG, NOW)).toBe(false);
  });

  it('does not trust a missing, future or malformed verification timestamp', () => {
    expect(canUseCachedEntitlements(null, CONFIG, NOW)).toBe(false);
    expect(canUseCachedEntitlements(NOW + 1, CONFIG, NOW)).toBe(false);
    expect(canUseCachedEntitlements(Number.NaN, CONFIG, NOW)).toBe(false);
  });
});

describe('image slots', () => {
  const free = resolveEntitlements(null, [], NOW);
  const supporter = resolveEntitlements(sub({}), [], NOW);

  it('gives the first three for free and offers no reward yet', () => {
    const state = resolveImageSlots(2, [], free, CONFIG);
    expect(state.total).toBe(3);
    expect(state.remaining).toBe(1);
    expect(state.rewardAvailable).toBe(false);
  });

  it('offers a reward once the free slots run out', () => {
    expect(resolveImageSlots(6, [], free, CONFIG).rewardAvailable).toBe(true);
  });

  it('reads one server-granted slot per new image ad', () => {
    const rewards: AppliedReward[] = [{ rewardKey: 'r1', slots: CONFIG.rewardedImageSlots }];
    const state = resolveImageSlots(3, rewards, free, CONFIG);
    expect(state.total).toBe(4);
    expect(state.remaining).toBe(1);
    expect(state.rewardAvailable).toBe(false);
  });

  it('renders a repeated server callback only once', () => {
    const rewards: AppliedReward[] = [
      { rewardKey: 'r1', slots: CONFIG.rewardedImageSlots },
      { rewardKey: 'r1', slots: CONFIG.rewardedImageSlots },
    ];
    expect(resolveImageSlots(3, rewards, free, CONFIG).total).toBe(4);
  });

  it('never gates a supporter behind an image reward', () => {
    const state = resolveImageSlots(50, [], supporter, CONFIG);
    expect(state.unlimited).toBe(true);
    expect(state.rewardAvailable).toBe(false);
  });

  it('never implies deleting images when supporter lapses', () => {
    // 20 uploaded, then the subscription ends: they keep them, they just
    // cannot add more. The content belongs to the writer.
    const state = resolveImageSlots(20, [], free, CONFIG);
    expect(state.used).toBe(20);
    expect(state.remaining).toBe(0);
  });
});

describe('ads', () => {
  const free = resolveEntitlements(null, [], NOW);
  const supporter = resolveEntitlements(sub({}), [], NOW);

  it('requests placements for free users only', () => {
    expect(shouldRequestAds(free)).toBe(true);
    expect(shouldRequestAds(supporter)).toBe(false);
  });

  it('never shows an interstitial to a supporter', () => {
    expect(canShowInterstitial(supporter, null, CONFIG, NOW)).toBe(false);
  });

  it('caps interstitial frequency', () => {
    expect(canShowInterstitial(free, null, CONFIG, NOW)).toBe(true);
    expect(canShowInterstitial(free, NOW - 5 * 60_000, CONFIG, NOW)).toBe(false);
    expect(canShowInterstitial(free, NOW - 25 * 60 * 60_000, CONFIG, NOW)).toBe(true);
  });
});

describe('resolveMonetizationConfig', () => {
  it('falls back to defaults for missing or invalid remote values', () => {
    const resolved = resolveMonetizationConfig({
      freeCharacterImageSlots: -3,
      rewardedImageSlots: 'many',
      interstitialCooldownMinutes: Number.NaN,
    });
    expect(resolved.freeCharacterImageSlots).toBe(3);
    expect(resolved.rewardedImageSlots).toBe(1);
    expect(resolved.interstitialCooldownMinutes).toBe(1440);
  });

  it('accepts a valid remote override', () => {
    expect(resolveMonetizationConfig({ interstitialCooldownMinutes: 45 })
      .interstitialCooldownMinutes).toBe(45);
  });
});

describe('ads port config', () => {
  it('uses Google public test ids outside a production build', () => {
    expect(resolveAdsConfig().testMode).toBe(true);
    expect(resolveAdsConfig({ appId: 'ca-app-pub-real~1' }).testMode).toBe(true);
  });

  it('disables a production build whose required identifiers are absent', () => {
    expect(resolveAdsConfig({ mode: 'PRODUCTION' }).enabled).toBe(false);
  });

  it('uses production mode only once the required ids are present', () => {
    const config = resolveAdsConfig({
      mode: 'PRODUCTION',
      appId: 'ca-app-pub-2420093804560916~9645917116',
      rewardedUnitId: 'ca-app-pub-2420093804560916/8562955648',
    });
    expect(config.testMode).toBe(false);
    expect(config.enabled).toBe(true);
    expect(config.rewardedUnitId).toBe('ca-app-pub-2420093804560916/8562955648');
  });

  it('never grants a reward when the provider is unavailable', async () => {
    // El puerto suplente es también el comportamiento ante un SDK caído.
    const port = new NoopAdsPort();
    await port.initialize();
    expect(port.isAvailable()).toBe(false);
    expect(await port.showRewarded('image-slots')).toEqual(NO_REWARD);
    expect(await port.showInterstitial()).toBe(false);
  });
});
