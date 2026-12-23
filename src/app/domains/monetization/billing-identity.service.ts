import { Injectable, inject } from '@angular/core';

import { BillingPort } from './billing.port';

/**
 * Keeps the store profile bound to the signed-in account.
 *
 * Split out of the adapter and out of `EntitlementsService` so the binding is
 * a named, testable responsibility rather than a side effect buried in a
 * session effect. The failure it exists to prevent is concrete: user A signs
 * out, user B signs in on the same device, and B inherits A's purchase
 * identity — and with it, A's subscription.
 *
 * Every call is best-effort. A device that cannot reach the billing provider
 * must still be able to sign in and write.
 */
@Injectable({ providedIn: 'root' })
export class BillingIdentityService {
  private readonly billing = inject(BillingPort);

  private boundUserId: string | null = null;
  private providerUserId: string | null = null;
  private desiredUserId: string | null = null;
  private pending: Promise<void> = Promise.resolve();

  async bind(userId: string): Promise<void> {
    this.desiredUserId = userId;
    if (this.boundUserId !== userId) this.boundUserId = null;
    return this.enqueue(async () => {
      if (this.desiredUserId !== userId) return;
      const adapter = this.billing as Partial<IdentifiableBilling>;
      if (this.providerUserId && this.providerUserId !== userId) {
        await adapter.logout?.();
        this.providerUserId = null;
      }
      if (this.providerUserId !== userId) {
        await adapter.identify?.(userId);
        this.providerUserId = userId;
      }
      if (this.desiredUserId === userId) this.boundUserId = userId;
    });
  }

  async unbind(): Promise<void> {
    this.desiredUserId = null;
    // Cleared first: even if the provider call fails, this process must not
    // believe it is still bound to the account that just signed out.
    this.boundUserId = null;
    return this.enqueue(async () => {
      if (!this.providerUserId) return;
      const adapter = this.billing as Partial<IdentifiableBilling>;
      await adapter.logout?.();
      this.providerUserId = null;
    });
  }

  private enqueue(operation: () => Promise<void>): Promise<void> {
    // SDK identity mutations must finish in order. A late identify can never
    // outrun logout or a new account; failures remain retryable, not trusted.
    this.pending = this.pending.then(operation).catch(() => {});
    return this.pending;
  }

  /** Exposed for tests and diagnostics. Never used to authorise anything. */
  currentBinding(): string | null {
    return this.boundUserId;
  }
}

/**
 * Optional capability. `BillingPort` deliberately does not require it: the
 * no-op port and the legacy Play adapter have no notion of a store profile,
 * and forcing them to implement one would be ceremony without meaning.
 */
export interface IdentifiableBilling {
  identify(userId: string): Promise<void>;
  logout(): Promise<void>;
}
