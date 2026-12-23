import {localizedDateFormat} from '../../shared/i18n/ui-locale';
import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';

import { ScriptoriaIconComponent } from '../../shared/components/scriptoria-icon.component';
import { environment } from '../../../environments/environment';
import { BillingPort } from './billing.port';
import { EntitlementsService } from './entitlements.service';
import { PurchaseService } from './purchase.service';
import { SUPPORTER_PRODUCT, verifiedSupporterBenefitLabels } from './supporter-product.models';
import {MercadoPagoService} from './mercadopago.service';
import {MercadoPagoSubscriptionComponent} from './mercadopago-subscription.component';
import { storePurchasesAllowed } from './store-distribution';

/**
 * Scriptoria Supporter.
 *
 * No es un paywall: enfatiza apoyar el desarrollo antes que comprar, dice con
 * todas las letras qué se conserva al cancelar y delega la compra real al
 * BillingPort. Sin tienda o producto configurados, el CTA no finge un checkout.
 */
@Component({
  selector: 'app-supporter',
  standalone: true,
  imports: [IonContent, RouterLink, ScriptoriaIconComponent,MercadoPagoSubscriptionComponent],
  template: `
    <ion-content [fullscreen]="true">
      <div class="scr-page is-narrow supporter">
        <a class="back" routerLink="/home">
          <app-icon name="arrow-left" size="16" />
          
          {{ tr('Inicio') }}
        </a>

        <p class="scr-eyebrow">
          <app-icon name="scr-achievement" size="13" />
          Scriptoria
        </p>
        <h1>{{ tr('Scriptoria Supporter') }}</h1>
        <p class="lede">{{ tr('Una forma clara de apoyar Scriptoria con beneficios que ya están activos.') }}</p>

        @if(webBilling.enabled){<app-mercadopago-subscription />}@else{
        <section class="supporter-status" [attr.data-status]="statusTone()">
          <span>{{ statusLabel() }}</span>
          @if (periodLabel(); as period) { <small>{{ period }}</small> }
        </section>

        @if (isSupporter()) {
          <p class="already">
            <app-icon name="check-circle" size="17" />
            
            {{ tr('Ya estás apoyando el desarrollo. Gracias de verdad.') }}
          </p>
        } @else if (storePurchases) {
          <p class="price"><strong>{{ storePrice() || targetMonthlyPrice }}</strong> <span>{{ tr('/ mes') }}</span></p>
        }
        }

        <ul class="perks">
          @for (perk of perks; track perk) {
            <li>
              <app-icon name="check" size="15" />
              {{ perk }}
            </li>
          }
        </ul>

        <section class="fine">
          <h2>{{ tr('Qué pasa si cancelas') }}</h2>
          <p>
            
            {{ tr('Conservas') }} <strong>{{ tr('todo lo que has escrito') }}</strong>{{ tr(': proyectos, capítulos, personajes, mundo e imágenes. Nada se borra nunca.') }}
          </p>
          <p>
            
            {{ tr('Dejas de tener la experiencia sin anuncios y la insignia Supporter. Para') }} <em>{{ tr('añadir') }}</em>  {{ tr('nuevos retratos de personajes vuelven los límites y recompensas de la versión gratuita. Lo ya subido se queda.') }}
          </p>
          <p>
            
            {{ tr('Los temas que ganaste escribiendo son tuyos y no dependen de esto.') }}
          </p>
        </section>

        @if (!storePurchases) {
          <p class="pending" role="status">{{ tr('Las compras no están disponibles en esta versión de Scriptoria. Si ya apoyas Scriptoria, tus beneficios siguen activos en tu cuenta.') }}</p>
        } @else if (!isSupporter() && !webBilling.enabled) {
          <button
            type="button"
            class="scr-button is-primary is-block"
            [disabled]="purchase.busy() || !purchaseReady()"
            (click)="buy()"
          >
            {{ purchase.busy() ? tr('Conectando con la tienda…') : tr('Apoyar Scriptoria') }}
          </button>
          <button
            type="button"
            class="restore"
            [disabled]="purchase.busy()"
            (click)="restore()"
          >{{ tr('Restaurar compra') }}</button>
          @if (purchase.message(); as message) { <p class="purchase-message" role="status">{{ message }}</p> }
          @if (!purchaseReady()) {
            <p class="pending">{{ tr('La compra se activará cuando Play Billing y el producto mensual estén configurados en este dispositivo.') }}</p>
          }
        }
      </div>
    </ion-content>
  `,
  styles: [`
    .supporter { display: grid; gap: var(--scr-space-4); }

    .back {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      justify-self: start;
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
      text-decoration: none;
    }

    h1 {
      font-family: var(--scr-font-display);
      font-size: var(--scr-type-display);
      font-weight: var(--scr-weight-semibold);
      letter-spacing: var(--scr-tracking-display);
    }

    .lede { color: var(--scr-text-secondary); line-height: var(--scr-leading-relaxed); }

    .price { color: var(--scr-gold); font-family: var(--scr-font-display); }
    .price strong { font-size: 2rem; font-weight: var(--scr-weight-semibold); }
    .price span { color: var(--scr-text-muted); font-size: var(--scr-type-small); }

    .supporter-status {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      width: fit-content;
      padding: 7px 10px;
      border: 1px solid var(--scr-border-subtle);
      border-radius: 999px;
      color: var(--scr-text-secondary);
      background: var(--scr-panel-inset);
      font-size: var(--scr-type-small);
      font-weight: var(--scr-weight-bold);
    }

    .supporter-status[data-status="active"] { border-color: color-mix(in srgb, var(--scr-gold) 52%, var(--scr-border)); color: var(--scr-gold); }
    .supporter-status[data-status="pending"] { border-color: color-mix(in srgb, var(--scr-warning) 55%, var(--scr-border)); color: var(--scr-warning); }
    .supporter-status[data-status="expired"] { color: var(--scr-text-muted); }
    .supporter-status small { color: var(--scr-text-muted); font-weight: var(--scr-weight-medium); }

    .already {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      padding: var(--scr-space-3) var(--scr-space-4);
      border: 1px solid color-mix(in srgb, var(--scr-gold) 34%, transparent);
      border-radius: var(--scr-radius-md);
      background: var(--scr-gold-soft);
      color: var(--scr-gold);
      font-size: var(--scr-type-small);
    }

    .perks { display: grid; gap: var(--scr-space-2); list-style: none; }

    .perks li {
      display: flex;
      align-items: center;
      gap: var(--scr-space-2);
      color: var(--scr-text-secondary);
      font-size: var(--scr-type-small);
    }

    .perks app-icon { flex: none; color: var(--scr-accent-contrast); }

    .fine {
      display: grid;
      gap: var(--scr-space-2);
      padding: var(--scr-space-4);
      border: 1px solid var(--scr-border-subtle);
      border-radius: var(--scr-radius-lg);
      background: var(--scr-panel-bg);
    }

    .fine h2 {
      font-family: var(--scr-font-display);
      font-size: var(--scr-type-heading);
      font-weight: var(--scr-weight-semibold);
    }

    .fine p { color: var(--scr-text-secondary); font-size: var(--scr-type-small); line-height: var(--scr-leading-relaxed); }

    .pending { color: var(--scr-text-muted); font-size: var(--scr-type-micro); text-align: center; }
    .restore { justify-self: center; border: 0; background: transparent; color: var(--scr-gold); font: inherit; font-size: var(--scr-type-small); font-weight: var(--scr-weight-bold); }
    .restore:disabled { opacity: .52; }
    .purchase-message { margin: 0; padding: var(--scr-space-3); border-radius: var(--scr-radius-md); background: color-mix(in srgb, var(--scr-accent) 10%, var(--scr-panel-bg)); color: var(--scr-text-secondary); font-size: var(--scr-type-small); line-height: var(--scr-leading-normal); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupporterPage implements OnInit {
  readonly tr = uiText;

  private readonly entitlements = inject(EntitlementsService);
  private readonly billing = inject(BillingPort);
  readonly purchase = inject(PurchaseService);
  readonly webBilling=inject(MercadoPagoService);

  readonly isSupporter = computed(() => this.entitlements.isSupporter());
  /** Amazon Appstore builds show status and benefits, never a checkout. */
  readonly storePurchases = storePurchasesAllowed(environment);
  readonly storeAvailable = signal(false);
  readonly storePrice = signal<string | null>(null);
  readonly productId = environment.supporterProductId?.trim() ?? '';
  readonly purchaseReady = computed(() => Boolean(this.productId) && this.storeAvailable());

  /** Sólo se comunica lo que supera el gate real de producto. */
  readonly perks = verifiedSupporterBenefitLabels();
  readonly targetMonthlyPrice = `US$${SUPPORTER_PRODUCT.monthly.targetPriceUsd.toFixed(2)}`;

  async ngOnInit(): Promise<void> {
    await this.refreshStoreAvailability();
  }

  async buy(): Promise<void> {
    if (!this.purchaseReady()) return;
    await this.purchase.buySupporter(this.productId);
  }

  async restore(): Promise<void> {
    await this.purchase.restore();
  }

  statusLabel(): string {
    const status = this.entitlements.subscription()?.status;
    if (!status) return uiText("Free");
    return {
      ACTIVE: 'Supporter activo',
      GRACE_PERIOD: 'Supporter activo',
      CANCELED: 'Cancelado',
      EXPIRED: 'Expirado',
      PAYMENT_FAILED: 'Pago pendiente',
      PENDING: 'Pendiente',
    }[status];
  }

  statusTone(): 'free' | 'active' | 'pending' | 'expired' {
    const status = this.entitlements.subscription()?.status;
    if (status === 'ACTIVE' || status === 'GRACE_PERIOD') return 'active';
    if (status === 'PENDING' || status === 'PAYMENT_FAILED') return 'pending';
    if (status === 'CANCELED' || status === 'EXPIRED') return 'expired';
    return 'free';
  }

  periodLabel(): string | null {
    const end = this.entitlements.subscription()?.currentPeriodEnd;
    return end ? `Hasta ${localizedDateFormat({ dateStyle: 'medium' }).format(end)}` : null;
  }

  private async refreshStoreAvailability(): Promise<void> {
    const available = await this.billing.isAvailable();
    this.storeAvailable.set(available);
    if (!available || !this.productId) return;
    const product = await this.billing.getProduct(this.productId);
    this.storePrice.set(product?.formattedPrice ?? null);
  }
}
