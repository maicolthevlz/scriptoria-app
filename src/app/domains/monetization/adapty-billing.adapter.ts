import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';

import { environment } from '../../../environments/environment';
import { SessionService } from '../../core/services';
import { AdaptyConfig, DEFAULT_ADAPTY_CONFIG, isAdaptyConfigured, looksLikePublicKey } from './adapty.config';
import { BillingPort, BillingProduct, PurchaseOutcome } from './billing.port';

/* ═══════════════════════════════════════════════════════════════════
   ADAPTY BILLING ADAPTER

   Adapty replaces the *client half* of purchasing — the store dialogue,
   the localized price, the restore mechanics. It replaces nothing on the
   authority side.

   The chain stays exactly as it was:

     store → receipt → OUR SERVER verifies against Google → writes
     → client re-reads `my_entitlements`

   What makes this safe rather than a second source of truth: a successful
   Adapty purchase hands back `android.purchaseToken`, which is precisely
   what `verify-purchase` already validates against the Google Play
   Developer API. So Adapty orchestrates and Google still adjudicates.

   `profile.accessLevels[...].isActive` is deliberately **not** returned as
   an entitlement. It is at best a hint, and this port cannot express a
   grant anyway — it returns an opaque token, never a right.
   ═══════════════════════════════════════════════════════════════════ */

/** Minimal shape we consume. Kept local so the SDK stays behind the port. */
interface AdaptyModule {
  activate(options: { apiKey: string; params?: Record<string, unknown> }): Promise<void>;
  identify(options: {
    customerUserId: string;
    params?: { android?: { obfuscatedAccountId: string } };
  }): Promise<void>;
  logout(): Promise<void>;
  getPaywall(options: { placementId: string }): Promise<AdaptyPaywallLike>;
  getPaywallProducts(options: { paywall: AdaptyPaywallLike }): Promise<AdaptyProductLike[]>;
  makePurchase(options: { product: AdaptyProductLike }): Promise<AdaptyPurchaseResultLike>;
  restorePurchases(): Promise<AdaptyProfileLike>;
  getProfile(): Promise<AdaptyProfileLike>;
}

interface AdaptyPaywallLike { readonly placementId?: string }

interface AdaptyProductLike {
  readonly vendorProductId: string;
  readonly price?: { readonly localizedString?: string; readonly amount?: number };
}

type AdaptyPurchaseResultLike =
  | { readonly type: 'pending' | 'user_cancelled' }
  | {
      readonly type: 'success';
      readonly profile?: AdaptyProfileLike;
      readonly android?: { readonly purchaseToken?: string };
      readonly ios?: { readonly jwsTransaction?: string };
    };

interface AdaptyProfileLike {
  readonly accessLevels?: Record<string, { readonly isActive: boolean }>;
}

@Injectable({ providedIn: 'root' })
export class AdaptyBillingAdapter extends BillingPort {
  private readonly sessions = inject(SessionService);

  private readonly config: AdaptyConfig = {
    publicSdkKey: environment.adapty?.publicSdkKey ?? DEFAULT_ADAPTY_CONFIG.publicSdkKey,
    accessLevelId: environment.adapty?.accessLevelId ?? DEFAULT_ADAPTY_CONFIG.accessLevelId,
    placementId: environment.adapty?.placementId ?? DEFAULT_ADAPTY_CONFIG.placementId,
  };

  private module: AdaptyModule | null = null;
  private activation: Promise<boolean> | null = null;
  private identifiedUserId: string | null = null;
  /** Cached so a paywall lookup does not repeat on every product read. */
  private paywall: AdaptyPaywallLike | null = null;

  override async isAvailable(): Promise<boolean> {
    // Adapty's Capacitor SDK supports iOS and Android only; on the web its
    // methods throw rather than no-op, so the check comes before activation.
    if (!Capacitor.isNativePlatform()) return false;
    if (!isAdaptyConfigured(this.config)) return false;

    if (!looksLikePublicKey(this.config.publicSdkKey)) {
      // A secret key in the bundle is the one mistake worth shouting about.
      console.error('[adapty] La clave configurada no parece una clave pública. Revisa environment.adapty.');
      return false;
    }

    this.activation ??= this.activate();
    return this.activation;
  }

  override async getProduct(productId: string): Promise<BillingProduct | null> {
    if (!(await this.isAvailable())) return null;

    try {
      const product = await this.findProduct(productId);
      const price = product?.price?.localizedString;
      // No store price means no price. Printing a hardcoded amount would
      // misstate the currency and the taxes of whoever is reading it.
      if (!product || !price) return null;
      return { productId: product.vendorProductId, formattedPrice: price };
    } catch {
      return null;
    }
  }

  override async purchase(productId: string): Promise<PurchaseOutcome> {
    if (!(await this.isAvailable())) return { kind: 'UNAVAILABLE' };

    const userId = this.sessions.user()?.id;
    if (!userId) return { kind: 'FAILED', reason: 'Debes iniciar sesión antes de comprar.' };

    try {
      await this.ensureIdentified(userId);

      const product = await this.findProduct(productId);
      if (!product) return { kind: 'FAILED', reason: 'El producto no está disponible en la tienda.' };

      const result = await this.module!.makePurchase({ product });

      if (result.type === 'user_cancelled') return { kind: 'CANCELED' };
      // Deferred payment methods (cash at a shop) leave an order nobody has
      // paid for yet. Granting here would be giving the product away.
      if (result.type === 'pending') return { kind: 'PENDING' };

      const purchaseToken = result.type === 'success' ? result.android?.purchaseToken : undefined;
      if (!purchaseToken) {
        // Without a receipt there is nothing for the server to verify. This
        // is a failure, not a purchase — the alternative would be exactly the
        // client-side grant this architecture forbids.
        return { kind: 'FAILED', reason: 'La tienda no devolvió comprobante verificable.' };
      }

      return { kind: 'PURCHASED', productId: product.vendorProductId, purchaseToken };
    } catch (error) {
      if (isCancellation(error)) return { kind: 'CANCELED' };
      return { kind: 'FAILED', reason: 'La compra no se completó.' };
    }
  }

  /**
   * Refreshes Adapty's profile from the store, then returns no receipts.
   *
   * That empty array is deliberate and load-bearing. Adapty's
   * `restorePurchases()` answers with a *profile*, not with the store
   * receipts, so the client has no evidence it could forward — and the only
   * thing it does hold, `accessLevels.isActive`, must never become a grant.
   *
   * `PurchaseService` reads the empty result as "nothing to submit" and asks
   * the server to reconcile instead, using credentials the client does not
   * have. Restore therefore stays server-authoritative by construction: there
   * is no code path where the device decides it is a Supporter.
   */
  override async restore(): Promise<readonly string[]> {
    if (!(await this.isAvailable())) return [];

    const userId = this.sessions.user()?.id;
    if (!userId) return [];

    try {
      await this.ensureIdentified(userId);
      await this.module!.restorePurchases();
      return [];
    } catch {
      return [];
    }
  }

  /**
   * Whether Adapty currently believes this user has the Supporter level.
   *
   * Exposed only so the Supporter page can distinguish "restored, waiting on
   * the server" from "nothing to restore". It is never an entitlement: the
   * caller must still refresh from `my_entitlements`.
   */
  async hasActiveAccessLevelHint(): Promise<boolean> {
    if (!(await this.isAvailable())) return false;
    try {
      const profile = await this.module!.getProfile();
      return profile.accessLevels?.[this.config.accessLevelId]?.isActive === true;
    } catch {
      return false;
    }
  }

  /** Binds the store profile to the signed-in account. */
  async identify(userId: string): Promise<void> {
    if (!(await this.isAvailable())) return;
    await this.ensureIdentified(userId);
  }

  /**
   * Unbinds on sign-out.
   *
   * Without this, the next person to sign in on the same device inherits the
   * previous account's Adapty profile — and with it their paywall state and
   * purchase identity.
   */
  async logout(): Promise<void> {
    this.identifiedUserId = null;
    this.paywall = null;
    if (!this.module) return;
    try {
      await this.module.logout();
    } catch {
      /* the local binding is cleared regardless */
    }
  }

  private async activate(): Promise<boolean> {
    try {
      const module = await import('@adapty/capacitor');
      const adapty = (module as unknown as { adapty: AdaptyModule }).adapty;

      const userId = this.sessions.user()?.id ?? null;
      const nativeIdentity = userId ? adaptyAndroidParams(userId) : {};
      await adapty.activate({
        apiKey: this.config.publicSdkKey,
        params: {
          logLevel: environment.production ? 'error' : 'verbose',
          ...(userId ? { customerUserId: userId } : {}),
          ...nativeIdentity,
        },
      });

      this.module = adapty;
      this.identifiedUserId = userId;
      return true;
    } catch (error) {
      console.warn('[adapty] No se pudo activar el SDK; las compras quedan no disponibles.', error);
      this.activation = null;
      return false;
    }
  }

  private async ensureIdentified(userId: string): Promise<void> {
    if (this.identifiedUserId === userId) return;
    // A different user on the same device must not inherit the previous
    // profile, so identify always follows a logout when the id changes.
    if (this.identifiedUserId) await this.module!.logout();
    await this.module!.identify({
      customerUserId: userId,
      params: adaptyAndroidParams(userId),
    });
    this.identifiedUserId = userId;
    this.paywall = null;
  }

  private async findProduct(productId: string): Promise<AdaptyProductLike | null> {
    this.paywall ??= await this.module!.getPaywall({ placementId: this.config.placementId });
    const products = await this.module!.getPaywallProducts({ paywall: this.paywall });
    return products.find(product => product.vendorProductId === productId) ?? null;
  }
}

function adaptyAndroidParams(
  userId: string,
): { android?: { obfuscatedAccountId: string } } {
  if (Capacitor.getPlatform() !== 'android') return {};
  return { android: { obfuscatedAccountId: userId } };
}

function isCancellation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /cancel/iu.test(message);
}
