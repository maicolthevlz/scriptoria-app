import { describe, expect, it } from 'vitest';

import { environment as amazon } from '../../../environments/environment.amazon';
import { environment as production } from '../../../environments/environment.production';
import { canUseWebBilling } from './mercadopago.models';
import { storePurchasesAllowed } from './store-distribution';

describe('store distribution', () => {
  it('keeps purchases on the Google Play build', () => {
    expect(storePurchasesAllowed(production)).toBe(true);
    expect(storePurchasesAllowed({})).toBe(true);
  });

  it('withholds every checkout on the Amazon Appstore build', () => {
    expect(storePurchasesAllowed(amazon)).toBe(false);
    expect(amazon.adapty?.publicSdkKey ?? '').toBe('');
    expect(amazon.supporterProductId ?? '').toBe('');
    expect(amazon.mercadoPago?.enabled).toBe(false);
    expect(canUseWebBilling(amazon.mercadoPago?.enabled === true, true, true, 'android')).toBe(false);
  });

  it('keeps the production identity on Amazon (backend and AdMob)', () => {
    expect(amazon.production).toBe(true);
    expect(amazon.supabaseUrl).toBe(production.supabaseUrl);
    expect(amazon.supabaseAnonKey).toBe(production.supabaseAnonKey);
    expect(amazon.adMob).toEqual(production.adMob);
    expect(amazon.oneSignal).toEqual(production.oneSignal);
  });
});
