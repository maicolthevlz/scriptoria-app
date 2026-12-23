import { Injectable } from '@angular/core';

/* ═══════════════════════════════════════════════════════════════════
   BILLING PORT

   Comprar NO concede nada. La tienda solo devuelve un comprobante; quien
   decide si hay suscripción es el servidor, tras verificarlo contra Google.

   Está prohibido por diseño el atajo «compra → el frontend pone supporter =
   true»: este puerto ni siquiera puede expresarlo. No devuelve derechos,
   devuelve un token opaco, y los derechos se releen de `my_entitlements`,
   cuya RLS deniega toda escritura desde el cliente.
   ═══════════════════════════════════════════════════════════════════ */

export type PurchaseOutcome =
  /** La tienda cobró. Todavía NO hay derecho: falta verificar en servidor. */
  | { readonly kind: 'PURCHASED'; readonly productId: string; readonly purchaseToken: string }
  /**
   * Google admite métodos de pago diferidos (efectivo en tienda física). El
   * pedido existe pero nadie ha pagado aún: conceder aquí sería regalar.
   */
  | { readonly kind: 'PENDING' }
  | { readonly kind: 'CANCELED' }
  | { readonly kind: 'UNAVAILABLE' }
  | { readonly kind: 'FAILED'; readonly reason: string };

export interface BillingProduct {
  readonly productId: string;
  /** Precio ya formateado por la tienda, en la moneda del usuario. */
  readonly formattedPrice: string;
}

export abstract class BillingPort {
  abstract isAvailable(): Promise<boolean>;
  abstract getProduct(productId: string): Promise<BillingProduct | null>;
  abstract purchase(productId: string): Promise<PurchaseOutcome>;
  /** Tokens de compras vigentes, para reconciliar tras reinstalar. */
  abstract restore(): Promise<readonly string[]>;
}

/** Suplente en web y sin plugin: no se puede comprar, y se dice claramente. */
@Injectable({ providedIn: 'root' })
export class NoopBillingPort extends BillingPort {
  override async isAvailable(): Promise<boolean> { return false; }
  override async getProduct(): Promise<BillingProduct | null> { return null; }
  override async purchase(): Promise<PurchaseOutcome> { return { kind: 'UNAVAILABLE' }; }
  override async restore(): Promise<readonly string[]> { return []; }
}

/* ── Qué hacer con cada desenlace ────────────────────────────────── */

/**
 * Si el desenlace justifica ir al servidor a verificar.
 *
 * Solo `PURCHASED` lo hace. `PENDING` explícitamente no: el pago puede tardar
 * días y Google avisará por su cuenta cuando se complete.
 */
export function shouldVerifyWithServer(outcome: PurchaseOutcome): outcome is Extract<
  PurchaseOutcome,
  { kind: 'PURCHASED' }
> {
  return outcome.kind === 'PURCHASED';
}

/** Mensaje para el usuario. Cancelar no es un error y no debe sonar a fallo. */
export function describeOutcome(outcome: PurchaseOutcome): string | null {
  switch (outcome.kind) {
    case 'PURCHASED':
      return null;
    case 'CANCELED':
      return null;
    case 'PENDING':
      return 'Tu pago está pendiente de confirmación. Se activará en cuanto la tienda lo complete.';
    case 'UNAVAILABLE':
      return 'Las compras no están disponibles en este dispositivo.';
    case 'FAILED':
      return 'No se pudo completar la compra. No se te ha cobrado nada.';
  }
}
