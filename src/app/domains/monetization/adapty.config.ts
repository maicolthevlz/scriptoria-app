/**
 * ADAPTY CONFIGURATION
 *
 * Every value here is a **public** identifier. Adapty's SDK key is designed to
 * ship inside the app, exactly like the Supabase anon key and the AdMob unit
 * ids: it identifies the app, it does not authorise anything. The credential
 * that *can* change a subscription lives only on the server, and Adapty's
 * webhook secret lives only in the Edge Function environment.
 *
 * Leaving `publicSdkKey` empty is a supported state, not a broken one: the
 * adapter reports billing unavailable and the Supporter page says so plainly.
 * That is how the app behaves on the web, in CI, and in any build whose store
 * configuration is not finished.
 */
export interface AdaptyConfig {
  /** Public SDK key from the Adapty dashboard. Empty disables billing. */
  readonly publicSdkKey: string;
  /**
   * Access level configured in Adapty that corresponds to Supporter.
   *
   * Read as a *hint* only. Scriptoria never grants `supporter` because Adapty
   * says so — the server verifies the store receipt and writes the
   * entitlement. This id exists so the client can show an optimistic state
   * while that verification is in flight.
   */
  readonly accessLevelId: string;
  /** Placement id whose paywall carries the Supporter products. */
  readonly placementId: string;
}

export const DEFAULT_ADAPTY_CONFIG: AdaptyConfig = {
  publicSdkKey: '',
  accessLevelId: 'supporter',
  placementId: 'supporter',
};

export function isAdaptyConfigured(config: AdaptyConfig): boolean {
  return config.publicSdkKey.trim().length > 0;
}

/**
 * Guards against the one configuration mistake that would be catastrophic:
 * pasting a secret key where the public one belongs.
 *
 * Adapty's public SDK keys are prefixed `public_live_`; secret keys carry a
 * different prefix and must never reach a bundle. A wrong key here should
 * fail loudly in development rather than ship.
 */
export function looksLikePublicKey(key: string): boolean {
  const value = key.trim();
  if (!value) return true;
  return value.startsWith('public_live_') || value.startsWith('public_test_');
}
