export abstract class PurchaseVerificationRepository {
  abstract verifyGooglePlayPurchase(purchaseToken: string, productId: string | null): Promise<boolean>;

  /**
   * Asks the server to reconcile this account's subscriptions with the
   * provider, without the client supplying any evidence.
   *
   * Restore needs this because Adapty returns a *profile*, not a receipt —
   * there is no token for the client to forward. The server reads the
   * subscription state with its own credentials, re-verifies it against the
   * store, and writes the entitlement. The client learns the outcome only by
   * re-reading `my_entitlements`.
   *
   * Returns whether the reconciliation ran, never whether access was granted.
   */
  abstract reconcileSubscriptions(): Promise<boolean>;
}
