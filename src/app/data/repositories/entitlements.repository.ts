import { Entitlement, Subscription } from '../../domains/monetization/entitlements.models';

/** Lo que el servidor dice que este usuario tiene derecho a usar. */
export interface EntitlementsSnapshot {
  /** Derechos vigentes según el servidor, ya filtrados por caducidad. */
  readonly entitlements: ReadonlySet<Entitlement>;
  /** Estado de la suscripción, para poder explicárselo al usuario. */
  readonly subscription: Subscription | null;
  /** Latest server expiry per right; null means an explicitly permanent grant.
   * Optional only for older adapters/caches, never used for server authorization. */
  readonly entitlementExpiresAt?: Readonly<Partial<Record<Entitlement, number | null>>>;
}

export const EMPTY_ENTITLEMENTS: EntitlementsSnapshot = {
  entitlements: new Set<Entitlement>(),
  subscription: null,
};

export abstract class EntitlementsRepository {
  abstract load(): Promise<EntitlementsSnapshot>;
}
