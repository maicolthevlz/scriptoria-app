import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { SessionService } from '../../core/services';
import {
  EMPTY_ENTITLEMENTS,
  EntitlementsRepository,
  EntitlementsSnapshot,
} from '../../data/repositories/entitlements.repository';
import { DEFAULT_MONETIZATION_CONFIG } from './monetization.config';
import { Entitlement, SUPPORTER_LABEL, canUseCachedEntitlements } from './entitlements.models';
import { SupporterGate, entitlementForSupporterGate } from './supporter-product.models';
import { BillingIdentityService } from './billing-identity.service';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import { EntitlementsCache, entitlementCacheStorage } from './entitlements-cache';

/**
 * Estado de derechos para la interfaz.
 *
 * Solo consume lo que el servidor concede; nada de lo que hay aquí autoriza
 * una escritura. Si esto falla, el usuario simplemente ve la experiencia
 * gratuita — nunca una pantalla bloqueada.
 */
@Injectable({ providedIn: 'root' })
export class EntitlementsService {
  private readonly repository = inject(EntitlementsRepository);
  private readonly session = inject(SessionService);
  private readonly billingIdentity = inject(BillingIdentityService);
  private readonly localTest = inject(LocalEcosystemTestService);
  private readonly cache = new EntitlementsCache(entitlementCacheStorage());

  private readonly snapshot = signal<EntitlementsSnapshot>(EMPTY_ENTITLEMENTS);
  private readonly lastVerifiedAt = signal<number | null>(null);
  /** Fuerza que los computeds se actualicen al vencer la ventana offline. */
  private readonly offlineExpiryTick = signal(0);
  private offlineExpiryTimer: ReturnType<typeof setTimeout> | null = null;
  private accountId: string | null = null;
  private refreshRevision = 0;
  private refreshTask: Promise<void> | null = null;
  readonly loading = signal(false);
  /** Ads wait for this before asking a provider, so a Supporter never sees a
   * request during the short entitlement-refresh window at sign-in. */
  readonly resolved = signal(false);
  /** A failed entitlement read is intentionally not treated as Free for ads. */
  readonly unavailable = signal(false);

  readonly subscription = computed(() => this.snapshot().subscription);

  /** Etiqueta cosmética. Nunca un rol. */
  readonly supporterLabel = SUPPORTER_LABEL;

  readonly isSupporter = computed(() => this.has('SUPPORTER_BADGE'));
  readonly adsFree = computed(() => this.has('ADS_FREE'));
  readonly mayRequestAds = computed(() => this.resolved() && !this.unavailable() && !this.adsFree());

  constructor() {
    const resume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (this.session.isAuthenticated()) void this.refresh();
    };
    if (typeof window !== 'undefined') window.addEventListener('online', resume);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resume);
    inject(DestroyRef).onDestroy(() => {
      this.refreshRevision++;
      this.clearOfflineExpiryTimer();
      if (typeof window !== 'undefined') window.removeEventListener('online', resume);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', resume);
    });
    // Los derechos son por cuenta: se cargan al iniciar sesión y se tiran al
    // cerrarla, para que un segundo usuario en el mismo dispositivo no herede
    // el Supporter del anterior.
    effect(() => {
      // Read every dependency this effect is *meant* to have, up front.
      const ready = this.session.ready();
      const authenticated = this.session.isAuthenticated();
      const userId = this.session.user()?.id ?? null;
      if (!ready) return;

      // Everything below is untracked on purpose. `refresh()` reads
      // `loading()` before writing it, and running that inside the reactive
      // context made this effect depend on a signal it writes — so it
      // retriggered itself. Measured on an Android device before the fix:
      // one visit to Inicio issued 52 my_entitlements and 52 subscriptions
      // requests instead of one each.
      untracked(() => {
        if (userId !== this.accountId) {
          if (this.accountId) this.cache.clear();
          this.accountId = userId;
          this.refreshRevision++;
          this.loading.set(false);
          this.snapshot.set(EMPTY_ENTITLEMENTS);
          this.lastVerifiedAt.set(null);
          this.clearOfflineExpiryTimer();
          const cached = userId ? this.cache.read(userId) : null;
          if (cached) {
            this.snapshot.set(cached.snapshot);
            this.lastVerifiedAt.set(cached.verifiedAt);
          }
        }
        if (!authenticated) {
          this.cache.clear();
          this.snapshot.set(EMPTY_ENTITLEMENTS);
          this.lastVerifiedAt.set(null);
          this.clearOfflineExpiryTimer();
          this.unavailable.set(false);
          this.resolved.set(true);
          // Unbind the store profile too. Without this the next person to sign
          // in on this device inherits the previous account's purchase identity.
          void this.billingIdentity.unbind();
          return;
        }
        this.unavailable.set(false);
        this.resolved.set(false);
        if (userId) void this.billingIdentity.bind(userId);
        void this.refresh();
      });
    });
  }

  has(entitlement: Entitlement): boolean {
    // QA local can exercise every Premium surface, but this state never leaves
    // the device and is compiled out of production behavior by the service.
    if (this.localTest.active()) return true;
    this.offlineExpiryTick();
    const snapshot = this.snapshot();
    const end = snapshot.entitlementExpiresAt?.[entitlement];
    // Legacy snapshots lack per-right expiry. Bound their UI hints to the
    // subscription period instead of letting ACTIVE mean permanent access.
    const expiresAt = end === undefined && !snapshot.entitlementExpiresAt
      ? snapshot.subscription?.currentPeriodEnd : end;
    if (typeof expiresAt === 'number' && expiresAt <= Date.now()) return false;
    if (this.unavailable() && !canUseCachedEntitlements(
      this.lastVerifiedAt(), DEFAULT_MONETIZATION_CONFIG,
    )) {
      return false;
    }
    return snapshot.entitlements.has(entitlement);
  }

  /** Gate de producto reutilizable. No sustituye autorización de servidor. */
  hasSupporterGate(gate: SupporterGate): boolean {
    return this.has(entitlementForSupporterGate(gate));
  }

  /** Llamar tras verificar una compra o completar una recompensa. */
  refresh(): Promise<void> {
    if (this.loading() && this.refreshTask) return this.refreshTask;
    const task = this.loadSnapshot();
    this.refreshTask = task;
    void task.finally(() => { if (this.refreshTask === task) this.refreshTask = null; });
    return task;
  }

  private async loadSnapshot(): Promise<void> {
    const revision = ++this.refreshRevision;
    const userId = this.session.user()?.id ?? null;
    this.loading.set(true);
    try {
      const snapshot = await this.repository.load();
      if (revision !== this.refreshRevision || userId !== (this.session.user()?.id ?? null)) return;
      this.snapshot.set(snapshot);
      const verifiedAt = Date.now();
      this.lastVerifiedAt.set(verifiedAt);
      if (userId) this.cache.write(userId, snapshot, verifiedAt);
      this.clearOfflineExpiryTimer();
      this.unavailable.set(false);
      this.scheduleOfflineExpiry();
    } catch {
      if (revision !== this.refreshRevision || userId !== (this.session.user()?.id ?? null)) return;
      // No asumir Free si perdimos la lectura: evita pedir un anuncio a un
      // Supporter mientras vuelve la conexión. El resto de la app sigue vivo.
      this.unavailable.set(true);
      this.scheduleOfflineExpiry();
    } finally {
      if (revision === this.refreshRevision) {
        this.loading.set(false);
        this.resolved.set(true);
      }
    }
  }

  private scheduleOfflineExpiry(): void {
    this.clearOfflineExpiryTimer();
    const verifiedAt = this.lastVerifiedAt();
    if (verifiedAt === null) return;

    const now = Date.now();
    const snapshot = this.snapshot();
    const deadlines = Object.values(snapshot.entitlementExpiresAt ?? {}).filter(
      (end): end is number => typeof end === 'number' && end > now,
    );
    if (!snapshot.entitlementExpiresAt && snapshot.subscription?.currentPeriodEnd
      && snapshot.subscription.currentPeriodEnd > now) deadlines.push(snapshot.subscription.currentPeriodEnd);
    // Recheck periodically even for permanent/manual grants, so a remote
    // revocation cannot live indefinitely in a continuously open client.
    const expiresAt = Math.min(verifiedAt + DEFAULT_MONETIZATION_CONFIG.entitlementOfflineGraceHours * 60 * 60_000,
      ...deadlines);
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      this.offlineExpiryTick.update(value => value + 1);
      return;
    }
    this.offlineExpiryTimer = setTimeout(() => {
      this.offlineExpiryTimer = null;
      this.offlineExpiryTick.update(value => value + 1);
      void this.refresh();
    }, remaining);
  }

  private clearOfflineExpiryTimer(): void {
    if (this.offlineExpiryTimer !== null) {
      clearTimeout(this.offlineExpiryTimer);
      this.offlineExpiryTimer = null;
    }
  }
}
