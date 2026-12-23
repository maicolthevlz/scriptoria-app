import { describe, expect, it } from 'vitest';

import { DISABLED_ADS_CONFIG, TEST_ADS_CONFIG, resolveAdsConfig } from './ads.port';

const REAL_APP = 'ca-app-pub-2420093804560916~9645917116';
const REAL_REWARDED = 'ca-app-pub-2420093804560916/8562955648';

describe('AdMob configuration', () => {
  it('uses only public Google test banner IDs outside production', () => {
    const config = resolveAdsConfig({ mode: 'TEST' });
    expect(config.testMode).toBe(true);
    expect(config.bannerHomeUnitId).toBe('ca-app-pub-3940256099942544/6300978111');
    expect(config).toEqual(TEST_ADS_CONFIG);
  });

  it('fails closed when production has no usable format', () => {
    expect(resolveAdsConfig({ mode: 'PRODUCTION', appId: REAL_APP }))
      .toEqual(DISABLED_ADS_CONFIG);
  });

  it('keeps configured production formats independent', () => {
    const config = resolveAdsConfig({
      mode: 'PRODUCTION', appId: REAL_APP, rewardedUnitId: REAL_REWARDED,
    });
    expect(config.enabled).toBe(true);
    expect(config.testMode).toBe(false);
    expect(config.rewardedUnitId).toBe(REAL_REWARDED);
    expect(config.bannerHomeUnitId).toBe('');
  });

  it.each([undefined, { mode: 'TEST' as const }, { appId: REAL_APP }])(
    'never falls back to demo ads in a production build: %j', config => {
      expect(resolveAdsConfig(config, true)).toEqual(DISABLED_ADS_CONFIG);
    },
  );

  it('preserves the real publisher and every configured unit without filling missing formats', () => {
    const config = resolveAdsConfig({ mode: 'PRODUCTION', appId: REAL_APP, rewardedUnitId: REAL_REWARDED }, true);
    expect(config).toMatchObject({ enabled: true, testMode: false, appId: REAL_APP,
      rewardedUnitId: REAL_REWARDED, bannerDefaultUnitId: '', interstitialUnitId: '' });
  });

  it('rejects the Google demo app even when labelled production', () => {
    expect(resolveAdsConfig({ mode: 'PRODUCTION', appId: TEST_ADS_CONFIG.appId,
      rewardedUnitId: TEST_ADS_CONFIG.rewardedUnitId }, true)).toEqual(DISABLED_ADS_CONFIG);
  });

  it.each(['not-an-id', TEST_ADS_CONFIG.rewardedUnitId, 'ca-app-pub-1111111111111111/1234567890'])(
    'rejects a malformed/demo/other-publisher unit: %s', rewardedUnitId => {
      expect(resolveAdsConfig({ mode: 'PRODUCTION', appId: REAL_APP, rewardedUnitId }, true))
        .toEqual(DISABLED_ADS_CONFIG);
    },
  );

  it('also rejects a stray demo banner beside a valid production rewarded unit', () => {
    expect(resolveAdsConfig({ mode: 'PRODUCTION', appId: REAL_APP, rewardedUnitId: REAL_REWARDED,
      bannerHomeUnitId: TEST_ADS_CONFIG.bannerHomeUnitId }, true)).toEqual(DISABLED_ADS_CONFIG);
  });

  it('normalizes whitespace and retains explicit QA device IDs without switching all users to test ads', () => {
    const config = resolveAdsConfig({ mode: 'PRODUCTION', appId: ` ${REAL_APP} `,
      rewardedUnitId: ` ${REAL_REWARDED} `, testDeviceIds: ['controlled-qa-device'] }, true);
    expect(config.enabled).toBe(true);
    expect(config.appId).toBe(REAL_APP);
    expect(config.rewardedUnitId).toBe(REAL_REWARDED);
    expect(config.testMode).toBe(false);
    expect(config.testDeviceIds).toEqual(['controlled-qa-device']);
  });
});
