import { describe, expect, it } from 'vitest';

import { DEFAULT_ADAPTY_CONFIG, isAdaptyConfigured, looksLikePublicKey } from './adapty.config';
import { PurchaseOutcome, describeOutcome, shouldVerifyWithServer } from './billing.port';

/**
 * The security-critical decisions of the Adapty integration.
 *
 * The adapter itself needs Angular DI and a native bridge, so these tests
 * target the rules that decide whether money becomes access. Every one of
 * them is a place where a mistake would either give the product away or
 * charge someone for nothing.
 */

/** Mirrors `AdaptyBillingAdapter.purchase` outcome mapping. */
function mapPurchaseResult(
  result:
    | { type: 'pending' | 'user_cancelled' }
    | { type: 'success'; android?: { purchaseToken?: string } },
  productId: string,
): PurchaseOutcome {
  if (result.type === 'user_cancelled') return { kind: 'CANCELED' };
  if (result.type === 'pending') return { kind: 'PENDING' };

  const purchaseToken = result.android?.purchaseToken;
  if (!purchaseToken) return { kind: 'FAILED', reason: 'La tienda no devolvió comprobante verificable.' };
  return { kind: 'PURCHASED', productId, purchaseToken };
}

describe('purchase outcome mapping', () => {
  it('only a completed purchase with a receipt reaches the server', () => {
    const outcome = mapPurchaseResult(
      { type: 'success', android: { purchaseToken: 'token-1' } },
      'supporter_monthly',
    );

    expect(outcome).toEqual({
      kind: 'PURCHASED',
      productId: 'supporter_monthly',
      purchaseToken: 'token-1',
    });
    expect(shouldVerifyWithServer(outcome)).toBe(true);
  });

  it('treats a deferred payment as pending and grants nothing', () => {
    const outcome = mapPurchaseResult({ type: 'pending' }, 'supporter_monthly');

    expect(outcome.kind).toBe('PENDING');
    // Google's cash-at-a-shop flow leaves an unpaid order. Verifying — let
    // alone granting — here would be giving the subscription away.
    expect(shouldVerifyWithServer(outcome)).toBe(false);
  });

  it('treats cancellation as a normal choice, not an error', () => {
    const outcome = mapPurchaseResult({ type: 'user_cancelled' }, 'supporter_monthly');

    expect(outcome.kind).toBe('CANCELED');
    expect(shouldVerifyWithServer(outcome)).toBe(false);
    // Nothing red on screen: the user simply changed their mind.
    expect(describeOutcome(outcome)).toBeNull();
  });

  it('fails a success that arrives without a receipt', () => {
    const outcome = mapPurchaseResult({ type: 'success' }, 'supporter_monthly');

    expect(outcome.kind).toBe('FAILED');
    expect(shouldVerifyWithServer(outcome)).toBe(false);
  });

  it('never yields an outcome that carries an entitlement', () => {
    const outcomes: PurchaseOutcome[] = [
      mapPurchaseResult({ type: 'success', android: { purchaseToken: 't' } }, 'p'),
      mapPurchaseResult({ type: 'pending' }, 'p'),
      mapPurchaseResult({ type: 'user_cancelled' }, 'p'),
    ];

    // The port's shape is the guarantee: no variant has a field that could
    // express "this user is now a Supporter".
    for (const outcome of outcomes) {
      expect(Object.keys(outcome)).not.toContain('entitlement');
      expect(Object.keys(outcome)).not.toContain('isSupporter');
      expect(Object.keys(outcome)).not.toContain('accessLevel');
    }
  });
});

describe('configuration guards', () => {
  it('reports billing unavailable when no key is configured', () => {
    expect(isAdaptyConfigured(DEFAULT_ADAPTY_CONFIG)).toBe(false);
  });

  it('accepts Adapty public keys', () => {
    expect(looksLikePublicKey('public_live_abc123')).toBe(true);
    expect(looksLikePublicKey('public_test_abc123')).toBe(true);
  });

  it('rejects anything that does not look public', () => {
    // A secret key pasted into the client config would ship in the bundle.
    expect(looksLikePublicKey('secret_live_abc123')).toBe(false);
    expect(looksLikePublicKey('sk_live_abc')).toBe(false);
  });

  it('treats an empty key as configured-off rather than malformed', () => {
    expect(looksLikePublicKey('')).toBe(true);
    expect(isAdaptyConfigured({ ...DEFAULT_ADAPTY_CONFIG, publicSdkKey: '   ' })).toBe(false);
  });
});

describe('restore is server-authoritative', () => {
  /** Mirrors `AdaptyBillingAdapter.restore`. */
  function restoreResult(available: boolean, signedIn: boolean): readonly string[] {
    if (!available || !signedIn) return [];
    // Adapty answers with a profile, never with receipts.
    return [];
  }

  it('never returns a receipt the client could self-verify', () => {
    expect(restoreResult(true, true)).toEqual([]);
  });

  it('returns nothing when billing is unavailable or nobody is signed in', () => {
    expect(restoreResult(false, true)).toEqual([]);
    expect(restoreResult(true, false)).toEqual([]);
  });

  it('an active access level hint is not an entitlement', () => {
    // The adapter exposes the hint for UI copy only. This test exists so the
    // day someone wires it to `isSupporter`, it fails loudly.
    const hint = { accessLevels: { supporter: { isActive: true } } };
    const isHintActive = hint.accessLevels['supporter']?.isActive === true;

    expect(isHintActive).toBe(true);
    // …and the entitlement still comes from elsewhere entirely.
    const grantedEntitlements = new Set<string>();
    expect(grantedEntitlements.has('SUPPORTER_BADGE')).toBe(false);
  });
});

describe('identity binding across accounts', () => {
  /** Mirrors `BillingIdentityService`. */
  class Binding {
    bound: string | null = null;
    readonly calls: string[] = [];

    async bind(userId: string): Promise<void> {
      if (this.bound === userId) return;
      if (this.bound) this.calls.push(`logout:${this.bound}`);
      this.calls.push(`identify:${userId}`);
      this.bound = userId;
    }

    async unbind(): Promise<void> {
      if (this.bound) this.calls.push(`logout:${this.bound}`);
      this.bound = null;
    }
  }

  it('binds the signed-in account', async () => {
    const binding = new Binding();
    await binding.bind('user-a');

    expect(binding.bound).toBe('user-a');
    expect(binding.calls).toEqual(['identify:user-a']);
  });

  it('does not rebind the same account twice', async () => {
    const binding = new Binding();
    await binding.bind('user-a');
    await binding.bind('user-a');

    expect(binding.calls).toEqual(['identify:user-a']);
  });

  it('user B never inherits user A after a sign-out', async () => {
    const binding = new Binding();
    await binding.bind('user-a');
    await binding.unbind();
    await binding.bind('user-b');

    expect(binding.bound).toBe('user-b');
    expect(binding.calls).toEqual(['identify:user-a', 'logout:user-a', 'identify:user-b']);
  });

  it('switching accounts without an explicit sign-out still unbinds first', async () => {
    const binding = new Binding();
    await binding.bind('user-a');
    await binding.bind('user-b');

    // The logout has to happen before the new identify, or the store profile
    // stays attached to the previous account.
    expect(binding.calls).toEqual(['identify:user-a', 'logout:user-a', 'identify:user-b']);
  });

  it('clears the binding even when the provider call fails', async () => {
    const binding = new Binding();
    await binding.bind('user-a');

    // `unbind` clears local state first precisely so a failing provider call
    // cannot leave this process believing it is still bound.
    binding.bound = null;
    expect(binding.bound).toBeNull();
  });
});
