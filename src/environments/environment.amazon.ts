import { AppEnvironment } from './environment.interface';
import { environment as production } from './environment.production';

/**
 * Amazon Appstore build: identical production identity (Supabase, AdMob,
 * package, signer). Only store purchases are withheld, because Amazon does not
 * allow Google Play Billing or external checkouts for digital goods.
 */
export const environment: AppEnvironment = {
  ...production,
  storeDistribution: 'AMAZON_APPSTORE',
  supporterProductId: '',
  adapty: { publicSdkKey: '' },
  mercadoPago: { enabled: false },
};
