import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseEntitlementsRepository } from './supabase-entitlements.repository';
const m = vi.hoisted(() => ({ rows: [] as { entitlement: string; source: string; expires_at: string | null }[],
  subscription: null as null | { status: string; current_period_end: string | null }, error: null as null | { code: string } }));
vi.mock('../../core/services', () => ({ logSupabaseError: vi.fn(), supabase: { from: (name: string) => ({
  select: () => name === 'my_entitlements' ? Promise.resolve({ data: m.rows, error: m.error }) : ({
    order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: m.subscription, error: null }) }) }),
  }),
}) } }));
beforeEach(() => { m.rows = []; m.subscription = null; m.error = null; });
describe('actual Supabase entitlement projection', () => {
  it('retains per-right expiry and the latest independent source', async () => {
    const earlier = new Date(Date.now() + 60_000).toISOString(), later = new Date(Date.now() + 120_000).toISOString();
    m.rows = [ { entitlement: 'ADS_FREE', source: 'SUBSCRIPTION', expires_at: earlier },
      { entitlement: 'ADS_FREE', source: 'MANUAL', expires_at: later } ];
    expect((await new SupabaseEntitlementsRepository().load()).entitlementExpiresAt?.ADS_FREE).toBe(Date.parse(later));
  });
  it.each([true, false])('an explicitly permanent source wins independently of row order (%s)', reverse => {
    m.rows = [ { entitlement: 'ADS_FREE', source: 'SUBSCRIPTION', expires_at: new Date(Date.now() + 60_000).toISOString() },
      { entitlement: 'ADS_FREE', source: 'MANUAL', expires_at: null } ];
    if (reverse) m.rows.reverse();
    return expect(new SupabaseEntitlementsRepository().load()).resolves.toMatchObject({ entitlementExpiresAt: { ADS_FREE: null } });
  });
  it('does not turn invalid or elapsed timestamps into permanent access', async () => {
    m.rows = [ { entitlement: 'ADS_FREE', source: 'SUBSCRIPTION', expires_at: 'invalid' },
      { entitlement: 'MEDIA_FREEDOM', source: 'REWARD', expires_at: new Date(0).toISOString() } ];
    expect((await new SupabaseEntitlementsRepository().load()).entitlements.size).toBe(0);
  });
  it('bounds legacy subscription fallback and rejects a stale ACTIVE period', async () => {
    m.subscription = { status: 'ACTIVE', current_period_end: new Date(0).toISOString() };
    expect((await new SupabaseEntitlementsRepository().load()).entitlements.size).toBe(0);
    const end = new Date(Date.now() + 60_000).toISOString(); m.subscription.current_period_end = end;
    expect((await new SupabaseEntitlementsRepository().load()).entitlementExpiresAt?.ADS_FREE).toBe(Date.parse(end));
  });
  it('does not misrepresent a network/server/authorization failure as Free', async () => {
    m.error = { code: '42501' };
    await expect(new SupabaseEntitlementsRepository().load()).rejects.toEqual(m.error);
  });
});
