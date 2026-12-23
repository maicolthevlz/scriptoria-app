import { describe, expect, it } from 'vitest';

import {
  SUPPORTER_PRODUCT,
  entitlementForSupporterGate,
  hasSupporterGate,
  verifiedSupporterBenefitLabels,
} from './supporter-product.models';

describe('Scriptoria Supporter product', () => {
  it('defines one monthly target and reserves annual without inventing a price', () => {
    expect(SUPPORTER_PRODUCT.id).toBe('supporter');
    expect(SUPPORTER_PRODUCT.monthly).toEqual({
      cadence: 'MONTHLY', availability: 'CURRENT_TARGET', targetPriceUsd: 7.99,
    });
    expect(SUPPORTER_PRODUCT.annual).toEqual({
      cadence: 'ANNUAL', availability: 'RESERVED', targetPriceUsd: null,
    });
  });

  it('advertises only benefits whose complete flow is verified', () => {
    expect(verifiedSupporterBenefitLabels()).toEqual([
      'Sin anuncios en las superficies monetizables',
      'Sin límite de retratos para personajes',
      'Insignia cosmética Supporter',
    ]);
    expect(SUPPORTER_PRODUCT.benefits
      .filter(benefit => benefit.readiness !== 'VERIFIED')
      .every(benefit => benefit.verifiedLabel === ''))
      .toBe(true);
  });

  it('uses stable entitlements for reusable gates, never visible labels', () => {
    expect(entitlementForSupporterGate('AD_FREE_EXPERIENCE')).toBe('ADS_FREE');
    expect(entitlementForSupporterGate('SUPPORTER_IDENTITY')).toBe('SUPPORTER_BADGE');
    expect(hasSupporterGate(new Set(['ADS_FREE']), 'AD_FREE_EXPERIENCE')).toBe(true);
    expect(hasSupporterGate(new Set(['ADS_FREE']), 'SUPPORTER_IDENTITY')).toBe(false);
  });
});
