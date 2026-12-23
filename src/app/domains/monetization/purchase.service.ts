import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable, inject, signal } from '@angular/core';

import { PurchaseVerificationRepository } from '../../data/repositories/purchase-verification.repository';
import { BillingPort, PurchaseOutcome, describeOutcome, shouldVerifyWithServer } from './billing.port';
import { EntitlementsService } from './entitlements.service';
import { BrandOrchestratorService } from '../../shared/motion/brand/brand-orchestrator.service';

/* ═══════════════════════════════════════════════════════════════════
   COMPRA DE «DESARROLLADOR»

   El único camino permitido:

     tienda → comprobante → SERVIDOR verifica contra Google → escribe
     → el cliente RELEE `my_entitlements`

   En ningún punto el cliente decide que alguien es supporter. No es una
   convención: la RLS de `subscriptions` y `user_entitlements` no tiene
   políticas de escritura para `authenticated`, así que un cliente manipulado
   tampoco podría, aunque quisiera.
   ═══════════════════════════════════════════════════════════════════ */

/** Función de servidor que verifica el comprobante. */
export type PurchasePhase = 'IDLE' | 'BUYING' | 'VERIFYING' | 'DONE' | 'ERROR';

@Injectable({ providedIn: 'root' })
export class PurchaseService {
  private readonly billing = inject(BillingPort);
  private readonly entitlements = inject(EntitlementsService);
  private readonly verification = inject(PurchaseVerificationRepository);
  private readonly brand = inject(BrandOrchestratorService);

  readonly phase = signal<PurchasePhase>('IDLE');
  readonly message = signal<string | null>(null);

  readonly busy = () => this.phase() === 'BUYING' || this.phase() === 'VERIFYING';

  async buySupporter(productId: string): Promise<boolean> {
    if (this.busy()) return false;

    this.phase.set('BUYING');
    this.message.set(null);

    const outcome = await this.billing.purchase(productId);

    if (!shouldVerifyWithServer(outcome)) {
      this.finishWithoutGrant(outcome);
      return false;
    }

    this.phase.set('VERIFYING');
    const verified = await this.verify(outcome.purchaseToken, outcome.productId);

    if (!verified) {
      this.phase.set('ERROR');
      // Importante que el mensaje no culpe al usuario ni sugiera reintentar el
      // pago: ya pagó. Lo que falta es que el servidor lo confirme.
      this.message.set(
        uiText("Tu pago se registró, pero aún no hemos podido confirmarlo. Se activará solo; si no, escríbenos."),
      );
      return false;
    }

    // La verdad llega releyendo al servidor, no de lo que devuelva la compra.
    await this.entitlements.refresh();
    if (this.entitlements.unavailable()) {
      this.phase.set('ERROR');
      this.message.set(uiText("Tu pago fue verificado, pero aún no pudimos actualizar tus derechos. Se activará al recuperar la conexión."));
      return false;
    }
    this.phase.set('DONE');
    if (this.entitlements.isSupporter()) this.brand.premiumUnlocked();
    return true;
  }

  /**
   * Reconciliación tras reinstalar o cambiar de dispositivo.
   *
   * Se reenvían los comprobantes vigentes para que el servidor los revalide.
   * Es idempotente: `subscriptions` tiene índice único por (provider,
   * provider_subscription_id), así que reprocesar no duplica nada.
   */
  async restore(): Promise<void> {
    if (this.busy()) return;
    this.phase.set('VERIFYING');
    this.message.set(null);

    try {
      if (!(await this.billing.isAvailable())) {
        this.phase.set('ERROR');
        this.message.set(uiText("Restaurar compras solo está disponible cuando Play Billing está configurado en este dispositivo."));
        return;
      }
      const tokens = await this.billing.restore();
      if (!tokens.length) {
        // Adapty hands back a profile rather than receipts, so there is
        // nothing for the client to forward. The server reconciles with its
        // own credentials instead — which keeps restore server-authoritative
        // rather than trusting whatever the SDK reports locally.
        await this.verification.reconcileSubscriptions();
        await this.entitlements.refresh();
        if (this.entitlements.unavailable()) {
          this.phase.set('ERROR');
          this.message.set(uiText("No pudimos consultar tus derechos todavía. Inténtalo cuando vuelva la conexión."));
          return;
        }
        this.phase.set('DONE');
        this.message.set(this.entitlements.isSupporter()
          ? 'Tus derechos ya estaban vinculados a esta cuenta de Scriptoria.'
          : 'No encontramos una compra verificada para esta cuenta de Scriptoria.');
        return;
      }
      // Verification is revision-fenced per user, not per receipt. Parallel
      // restores supersede one another before the first store call commits.
      const verification: boolean[] = [];
      for (const token of new Set(tokens)) verification.push(await this.verify(token, null));
      if (verification.some(result => !result)) {
        this.phase.set('ERROR');
        this.message.set(uiText("Encontramos una compra, pero aún no pudimos confirmarla con el servidor. No se concedió ningún derecho hasta verificarla."));
        return;
      }
      await this.entitlements.refresh();
      if (this.entitlements.unavailable()) {
        this.phase.set('ERROR');
        this.message.set(uiText("Las compras se verificaron, pero no pudimos actualizar tus derechos todavía."));
        return;
      }
      this.phase.set('DONE');
      this.message.set(uiText("Tus compras se restauraron y los derechos se actualizaron."));
    } catch {
      this.phase.set('ERROR');
      this.message.set(uiText("No se pudieron restaurar las compras."));
    }
  }

  private async verify(purchaseToken: string, productId: string | null): Promise<boolean> {
    return this.verification.verifyGooglePlayPurchase(purchaseToken, productId);
  }

  private finishWithoutGrant(outcome: PurchaseOutcome): void {
    const message = describeOutcome(outcome);
    this.message.set(message);
    // Cancelar es una decisión legítima, no un error: la interfaz vuelve a
    // reposo sin pintar nada en rojo.
    this.phase.set(outcome.kind === 'CANCELED' ? 'IDLE' : 'ERROR');
  }
}
