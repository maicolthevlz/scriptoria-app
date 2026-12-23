import type { EntitlementsSnapshot } from '../../data/repositories/entitlements.repository';
import { canUseCachedEntitlements, type Entitlement, type Subscription } from './entitlements.models';
import { DEFAULT_MONETIZATION_CONFIG } from './monetization.config';

const KEY = 'scriptoria.entitlements-cache.v1';
const RIGHTS: readonly Entitlement[] = ['ADS_FREE', 'WRITING_INTELLIGENCE_FULL', 'MEDIA_FREEDOM',
  'SUPPORTER_THEMES', 'SUPPORTER_BADGE', 'EXTENDED_VERSION_HISTORY', 'PREMIUM_FILE_STORAGE'];
const STATUSES = ['ACTIVE', 'GRACE_PERIOD', 'CANCELED', 'EXPIRED', 'PAYMENT_FAILED', 'PENDING'];

/** Device UI hint only. Server authorization never consumes this cache. */
export class EntitlementsCache {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {}

  read(userId: string, now = Date.now()): { snapshot: EntitlementsSnapshot; verifiedAt: number } | null {
    try {
      const value = JSON.parse(this.storage?.getItem(KEY) ?? 'null');
      if (!value || value.version !== 1 || value.userId !== userId || !userId
        || typeof value.verifiedAt !== 'number'
        || !canUseCachedEntitlements(value.verifiedAt, DEFAULT_MONETIZATION_CONFIG, now)
        || !Array.isArray(value.entitlements) || value.entitlements.some((right: unknown) => !RIGHTS.includes(right as Entitlement))) return null;
      const subscription: Subscription | null = value.subscription;
      if (subscription !== null && (!subscription || !STATUSES.includes(subscription.status)
        || (subscription.currentPeriodEnd !== null && (typeof subscription.currentPeriodEnd !== 'number'
          || !Number.isFinite(subscription.currentPeriodEnd))))) return null;
      const expiry = value.entitlementExpiresAt;
      if (expiry !== undefined && (!expiry || typeof expiry !== 'object' || Array.isArray(expiry)
        || Object.entries(expiry).some(([key, end]) => !RIGHTS.includes(key as Entitlement)
          || (end !== null && (typeof end !== 'number' || !Number.isFinite(end)))))) return null;
      return { snapshot: { entitlements: new Set(value.entitlements), subscription,
        ...(expiry === undefined ? {} : { entitlementExpiresAt: expiry }) }, verifiedAt: value.verifiedAt };
    } catch { return null; }
  }

  write(userId: string, snapshot: EntitlementsSnapshot, verifiedAt: number): void {
    if (!userId) return;
    try { this.storage?.setItem(KEY, JSON.stringify({ version: 1, userId, verifiedAt,
      entitlements: [...snapshot.entitlements], subscription: snapshot.subscription,
      entitlementExpiresAt: snapshot.entitlementExpiresAt })); }
    catch { /* Storage denial must not interrupt a purchase or writing. */ }
  }

  clear(): void {
    try { this.storage?.removeItem(KEY); } catch { /* The account check still isolates stale data. */ }
  }
}

export function entitlementCacheStorage(): Storage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
