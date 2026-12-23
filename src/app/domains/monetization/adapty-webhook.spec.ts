import { describe, expect, it } from 'vitest';

/**
 * Webhook admission and idempotency rules.
 *
 * The Edge Function runs on Deno and talks to Supabase, so these tests mirror
 * its decision logic. Each case is a way an attacker or a retrying provider
 * could otherwise grant, duplicate or misattribute a subscription.
 */

/* ── Mirrors of the function's pure logic ────────────────────────── */

const REVOKING_EVENTS = new Set([
  'subscription_expired',
  'subscription_refunded',
  'subscription_cancelled',
  'billing_issue_detected',
]);

const GRANTING_EVENTS = new Set([
  'subscription_initial_purchase',
  'subscription_renewed',
  'subscription_restored',
  'trial_started',
  'non_subscription_purchase',
]);

function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(value);
}

type Action = 'IGNORE' | 'REVOKE' | 'VERIFY_THEN_GRANT';

function decide(input: {
  configuredSecret: string | null;
  presentedHeader: string;
  eventType: string;
  customerUserId: string;
}): Action {
  if (!input.configuredSecret) return 'IGNORE';
  if (!timingSafeEqual(input.presentedHeader, input.configuredSecret)) return 'IGNORE';
  if (!input.eventType || !isUuid(input.customerUserId)) return 'IGNORE';
  if (REVOKING_EVENTS.has(input.eventType)) return 'REVOKE';
  if (GRANTING_EVENTS.has(input.eventType)) return 'VERIFY_THEN_GRANT';
  return 'IGNORE';
}

const SECRET = 'Bearer adapty-configured-secret';
const USER = '2f1c0b4e-9a3d-4f21-8b77-6a5c1d2e3f40';

/* ── Tests ───────────────────────────────────────────────────────── */

describe('webhook authentication', () => {
  it('accepts a request carrying the configured header', () => {
    expect(decide({
      configuredSecret: SECRET,
      presentedHeader: SECRET,
      eventType: 'subscription_renewed',
      customerUserId: USER,
    })).toBe('VERIFY_THEN_GRANT');
  });

  it('ignores a request with no header', () => {
    expect(decide({
      configuredSecret: SECRET,
      presentedHeader: '',
      eventType: 'subscription_renewed',
      customerUserId: USER,
    })).toBe('IGNORE');
  });

  it('ignores a request with the wrong secret', () => {
    expect(decide({
      configuredSecret: SECRET,
      presentedHeader: 'Bearer wrong-secret-same-length!!',
      eventType: 'subscription_renewed',
      customerUserId: USER,
    })).toBe('IGNORE');
  });

  it('accepts nothing at all when no secret is configured', () => {
    // An unauthenticated endpoint that writes entitlements would be the worst
    // hole in the product, so an unconfigured function refuses everything
    // rather than defaulting to open.
    expect(decide({
      configuredSecret: null,
      presentedHeader: SECRET,
      eventType: 'subscription_renewed',
      customerUserId: USER,
    })).toBe('IGNORE');
  });

  it('compares in constant time regardless of where they differ', () => {
    expect(timingSafeEqual('abcdef', 'abcdef')).toBe(true);
    expect(timingSafeEqual('abcdef', 'abcdeX')).toBe(false);
    expect(timingSafeEqual('abcdef', 'Xbcdef')).toBe(false);
    expect(timingSafeEqual('abc', 'abcdef')).toBe(false);
  });
});

describe('user attribution', () => {
  it('refuses an event without a resolvable Scriptoria user', () => {
    expect(decide({
      configuredSecret: SECRET,
      presentedHeader: SECRET,
      eventType: 'subscription_renewed',
      customerUserId: '',
    })).toBe('IGNORE');
  });

  it('refuses a customer id that is not one of ours', () => {
    // Guessing an owner would risk writing a subscription onto a stranger.
    expect(decide({
      configuredSecret: SECRET,
      presentedHeader: SECRET,
      eventType: 'subscription_renewed',
      customerUserId: 'adapty-internal-profile-id',
    })).toBe('IGNORE');
  });
});

describe('event classification', () => {
  it('re-verifies every granting event against the store', () => {
    for (const eventType of GRANTING_EVENTS) {
      expect(decide({
        configuredSecret: SECRET, presentedHeader: SECRET, eventType, customerUserId: USER,
      })).toBe('VERIFY_THEN_GRANT');
    }
  });

  it('applies revocations directly', () => {
    for (const eventType of REVOKING_EVENTS) {
      expect(decide({
        configuredSecret: SECRET, presentedHeader: SECRET, eventType, customerUserId: USER,
      })).toBe('REVOKE');
    }
  });

  it('fails in the safe direction for each class', () => {
    // Granting requires proof; revoking does not. Failing to revoke leaves a
    // refunded user with full access, which is strictly worse than revoking
    // one account too eagerly — that is recoverable with a restore.
    expect(decide({
      configuredSecret: SECRET, presentedHeader: SECRET,
      eventType: 'subscription_refunded', customerUserId: USER,
    })).toBe('REVOKE');
  });

  it('ignores event types it does not understand', () => {
    expect(decide({
      configuredSecret: SECRET, presentedHeader: SECRET,
      eventType: 'some_future_adapty_event', customerUserId: USER,
    })).toBe('IGNORE');
  });
});

describe('idempotency', () => {
  /** Mirrors the unique claim on `processed_provider_events`. */
  class EventLedger {
    private readonly seen = new Set<string>();
    grants = 0;

    deliver(eventId: string): boolean {
      if (this.seen.has(eventId)) return false;
      this.seen.add(eventId);
      this.grants += 1;
      return true;
    }
  }

  it('processes a delivery once', () => {
    const ledger = new EventLedger();
    expect(ledger.deliver('evt_1')).toBe(true);
    expect(ledger.grants).toBe(1);
  });

  it('ignores a replay of the same event', () => {
    const ledger = new EventLedger();
    ledger.deliver('evt_1');
    ledger.deliver('evt_1');
    ledger.deliver('evt_1');

    // Providers retry as a matter of course; a replay must never extend a
    // subscription or double-write a row.
    expect(ledger.grants).toBe(1);
  });

  it('still processes genuinely different events', () => {
    const ledger = new EventLedger();
    ledger.deliver('evt_1');
    ledger.deliver('evt_2');

    expect(ledger.grants).toBe(2);
  });

  it('derives a stable id when the payload carries none', () => {
    const derive = (event: Record<string, string>) =>
      [event['event_type'] ?? '', event['customer_user_id'] ?? '',
       event['event_datetime'] ?? '', event['profile_id'] ?? ''].join('|');

    const payload = {
      event_type: 'subscription_renewed',
      customer_user_id: USER,
      event_datetime: '2026-08-10T12:00:00Z',
      profile_id: 'prof_1',
    };

    // Two deliveries of the same event collide, which is the whole point.
    expect(derive(payload)).toBe(derive({ ...payload }));

    const ledger = new EventLedger();
    ledger.deliver(derive(payload));
    ledger.deliver(derive(payload));
    expect(ledger.grants).toBe(1);
  });
});
