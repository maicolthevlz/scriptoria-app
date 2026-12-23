import { describe, expect, it } from 'vitest';

import {
  DEFAULT_AD_RUNTIME_POLICY,
  interstitialEligible,
  normalizeAdRuntimePolicy,
} from './ad-runtime-policy.models';

describe('Ad runtime policy', () => {
  it('rejects excessive remote values and unknown placements', () => {
    const policy = normalizeAdRuntimePolicy({
      interstitial_cooldown_seconds: -1,
      max_interstitials_per_session: 99,
      banner_placements: ['HOME_NATIVE', 'WRITER_MODE'],
    });
    expect(policy.interstitialCooldownSeconds).toBe(60);
    expect(policy.maxInterstitialsPerSession).toBe(10);
    expect(policy.bannerPlacements).toEqual(['HOME_NATIVE']);
  });

  it('enforces cooldown and the per-session cap', () => {
    const now = 10_000_000;
    expect(interstitialEligible(DEFAULT_AD_RUNTIME_POLICY, 'SESSION_END_INTERSTITIAL', 0, null, now)).toBe(true);
    expect(interstitialEligible(DEFAULT_AD_RUNTIME_POLICY, 'SESSION_END_INTERSTITIAL', 0, now - 1_000, now)).toBe(false);
    expect(interstitialEligible(DEFAULT_AD_RUNTIME_POLICY, 'SESSION_END_INTERSTITIAL', 2, null, now)).toBe(false);
  });
  it('retains valid browsing placements without accepting fullscreen or unknown entries as banners',()=>{
    expect(normalizeAdRuntimePolicy({banner_placements:['VAULT_NATIVE','STATS_NATIVE','ARCHIVE_NATIVE','SESSION_END_INTERSTITIAL','EDITOR']}).bannerPlacements).toEqual(['VAULT_NATIVE','STATS_NATIVE','ARCHIVE_NATIVE']);
  });
});
