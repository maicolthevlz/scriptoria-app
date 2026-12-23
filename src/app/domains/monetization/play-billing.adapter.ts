import { Injectable } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';

import { SessionService } from '../../core/services';
import { BillingPort, BillingProduct, PurchaseOutcome } from './billing.port';

/* ═══════════════════════════════════════════════════════════════════
   PLAY BILLING — puente nativo

   DECISIÓN PENDIENTE (tuya, no mía):

   No existe un plugin Capacitor oficial de Google Play Billing, y no voy a
   inventarme el nombre de uno. Este adaptador habla contra el contrato
   `PlayBillingBridge` de abajo, que puede satisfacer:

     a) un plugin comunitario de in-app purchases, o
     b) un plugin propio de veinte líneas sobre la librería oficial
        `com.android.billingclient:billing`.

   Elegir es cambiar `BILLING_PLUGIN_NAME` y, si hace falta, los nombres de
   los métodos. Mientras tanto `isAvailable()` es false y la página de
   Desarrollador enseña que la compra no está disponible, sin romperse.

   FALTA CONFIGURAR:
     · Producto de suscripción en Play Console (ID mensual)
     · Cuenta de servicio con acceso a la Google Play Developer API
     · Secreto de la cuenta de servicio en el servidor, NUNCA en el cliente
   ═══════════════════════════════════════════════════════════════════ */

const BILLING_PLUGIN_NAME = 'InAppPurchases';

interface RawProduct {
  productId?: string;
  price?: string;
  formattedPrice?: string;
}

interface RawPurchase {
  productId?: string;
  purchaseToken?: string;
  token?: string;
  /** Google: 0 = UNSPECIFIED, 1 = PURCHASED, 2 = PENDING. */
  purchaseState?: number | string;
  userCancelled?: boolean;
}

export interface PlayBillingBridge {
  initialize?(): Promise<void>;
  getProduct(options: { productId: string }): Promise<RawProduct | null>;
  /** Native bridge must forward this to BillingFlowParams.setObfuscatedAccountId. */
  purchase(options: { productId: string; obfuscatedAccountId: string }): Promise<RawPurchase | null>;
  restorePurchases(): Promise<{ purchases?: RawPurchase[] } | RawPurchase[] | null>;
}

const BillingPlugin = registerPlugin<PlayBillingBridge>(BILLING_PLUGIN_NAME);

function bridgeAvailable(): boolean {
  return Capacitor.isPluginAvailable(BILLING_PLUGIN_NAME) && Capacitor.isNativePlatform();
}

@Injectable({ providedIn: 'root' })
export class PlayBillingAdapter extends BillingPort {
  private started = false;

  constructor(private readonly sessions: SessionService) { super(); }

  override async isAvailable(): Promise<boolean> {
    if (!bridgeAvailable()) return false;
    try {
      if (!this.started) {
        await BillingPlugin.initialize?.();
        this.started = true;
      }
      return true;
    } catch {
      return false;
    }
  }

  override async getProduct(productId: string): Promise<BillingProduct | null> {
    if (!(await this.isAvailable())) return null;
    try {
      const raw = await BillingPlugin.getProduct({ productId });
      const price = raw?.formattedPrice ?? raw?.price;
      // Sin precio de la tienda no se pinta nada: mostrar un importe escrito a
      // mano en el código sería mentir sobre la moneda y los impuestos del país.
      if (!raw?.productId || !price) return null;
      return { productId: raw.productId, formattedPrice: price };
    } catch {
      return null;
    }
  }

  override async purchase(productId: string): Promise<PurchaseOutcome> {
    if (!(await this.isAvailable())) return { kind: 'UNAVAILABLE' };
    const accountId = this.sessions.user()?.id;
    if (!accountId) return { kind: 'FAILED', reason: 'Debes iniciar sesión antes de comprar.' };

    try {
      const raw = await BillingPlugin.purchase({ productId, obfuscatedAccountId: accountId });
      if (!raw) return { kind: 'CANCELED' };
      if (raw.userCancelled) return { kind: 'CANCELED' };

      if (isPending(raw.purchaseState)) return { kind: 'PENDING' };

      const purchaseToken = raw.purchaseToken ?? raw.token;
      if (!purchaseToken) {
        // Sin comprobante no hay nada que verificar. Se trata como fallo, no
        // como compra: conceder aquí sería exactamente el atajo prohibido.
        return { kind: 'FAILED', reason: 'La tienda no devolvió comprobante.' };
      }

      return { kind: 'PURCHASED', productId: raw.productId ?? productId, purchaseToken };
    } catch (error) {
      if (isCancellation(error)) return { kind: 'CANCELED' };
      return { kind: 'FAILED', reason: 'La compra no se completó.' };
    }
  }

  override async restore(): Promise<readonly string[]> {
    if (!(await this.isAvailable())) return [];
    try {
      const raw = await BillingPlugin.restorePurchases();
      const list = Array.isArray(raw) ? raw : raw?.purchases ?? [];
      return list
        .map(purchase => purchase.purchaseToken ?? purchase.token)
        .filter((token): token is string => Boolean(token));
    } catch {
      return [];
    }
  }
}

function isPending(state: RawPurchase['purchaseState']): boolean {
  if (typeof state === 'number') return state === 2;
  return typeof state === 'string' && state.trim().toUpperCase() === 'PENDING';
}

function isCancellation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /cancel/iu.test(message);
}
