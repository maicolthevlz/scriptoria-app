import { describe, expect, it } from 'vitest';
import type { EntitlementsSnapshot } from '../../data/repositories/entitlements.repository';
import { EntitlementsCache } from './entitlements-cache';
import { DEFAULT_MONETIZATION_CONFIG } from './monetization.config';

const snapshot: EntitlementsSnapshot = { entitlements: new Set(['ADS_FREE']), subscription: { status: 'ACTIVE', currentPeriodEnd: 999999 } };
function fixture() {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); }, removeItem: (key: string) => { items.delete(key); } };
  return { items, storage, cache: new EntitlementsCache(storage) };
}
describe('account-scoped offline entitlement UI cache', () => {
  it('preserves independent expirations across reload without refreshing their age', () => {
    const { cache } = fixture();
    const timed = { ...snapshot, entitlementExpiresAt: { ADS_FREE: 2500 } };
    cache.write('a', timed, 1000);
    expect(cache.read('a', 2000)).toEqual({ snapshot: timed, verifiedAt: 1000 });
  });
  it('rejects malformed per-right expiration maps', () => {
    const { cache, items } = fixture(); cache.write('a', snapshot, 1000);
    for (const [key, json] of items) items.set(key, JSON.stringify({ ...JSON.parse(json), entitlementExpiresAt: { ADS_FREE: 'forever' } }));
    expect(cache.read('a', 2000)).toBeNull();
  });
  it('survives service restart without resetting verification age', () => {
    const { storage, cache } = fixture();
    cache.write('a', snapshot, 1000);
    expect(new EntitlementsCache(storage).read('a', 2000)).toEqual({ snapshot, verifiedAt: 1000 });
  });
  it('never lends rights to another account and clears at logout', () => {
    const { cache } = fixture();
    cache.write('a', snapshot, 1000);
    expect(cache.read('b', 2000)).toBeNull();
    cache.clear();
    expect(cache.read('a', 2000)).toBeNull();
  });
  it('rejects expired data and clock rollback', () => {
    const { cache } = fixture();
    cache.write('a', snapshot, 1000);
    expect(cache.read('a', 999)).toBeNull();
    expect(cache.read('a', 1001 + DEFAULT_MONETIZATION_CONFIG.entitlementOfflineGraceHours * 3600000)).toBeNull();
  });
  it('rejects malformed stored data and tolerates denied storage', () => {
    const { cache, items } = fixture();
    cache.write('a', snapshot, 1000);
    for (const key of items.keys()) items.set(key, '{broken');
    expect(cache.read('a', 2000)).toBeNull();
    const denied = new EntitlementsCache({ getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } });
    expect(denied.read('a')).toBeNull();
    expect(() => { denied.write('a', snapshot, 1000); denied.clear(); }).not.toThrow();
  });
});
