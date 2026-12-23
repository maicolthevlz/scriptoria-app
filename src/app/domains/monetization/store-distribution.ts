import { AppEnvironment } from '../../../environments/environment.interface';

/**
 * Whether this build may offer in-app purchases at all.
 *
 * Amazon Appstore builds return false: no Google Play Billing and no external
 * checkout. Entitlements the server already granted are unaffected, because
 * they are read from `my_entitlements`, not from the store.
 */
export function storePurchasesAllowed(env: Pick<AppEnvironment, 'storeDistribution'>): boolean {
  return env.storeDistribution !== 'AMAZON_APPSTORE';
}
