import { Injectable } from '@angular/core';
import { logSupabaseError, supabase } from '../../core/services';
import {
  Entitlement,
  Subscription,
  SubscriptionStatus,
  resolveEntitlements,
} from '../../domains/monetization/entitlements.models';
import {
  EntitlementsRepository,
  EntitlementsSnapshot,
} from '../repositories/entitlements.repository';

interface EntitlementRow {
  entitlement: string;
  source: string;
  expires_at: string | null;
}

interface SubscriptionRow {
  status: string;
  current_period_end: string | null;
}

const ENTITLEMENTS: readonly Entitlement[] = [
  'ADS_FREE',
  'WRITING_INTELLIGENCE_FULL',
  'MEDIA_FREEDOM',
  'SUPPORTER_THEMES',
  'SUPPORTER_BADGE',
  'EXTENDED_VERSION_HISTORY',
  'PREMIUM_FILE_STORAGE',
];

const STATUSES: readonly SubscriptionStatus[] = [
  'ACTIVE', 'GRACE_PERIOD', 'CANCELED', 'EXPIRED', 'PAYMENT_FAILED', 'PENDING',
];

@Injectable({ providedIn: 'root' })
export class SupabaseEntitlementsRepository extends EntitlementsRepository {
  /**
   * El servidor es la fuente autoritativa: `my_entitlements` ya filtra por
   * caducidad y por RLS, así que aquí no se recalcula nada de eso.
   *
   * `resolveEntitlements` sí se usa como red de seguridad para una ventana
   * concreta: entre que se verifica una compra y se escriben las filas de
   * derechos, la suscripción ya está ACTIVE pero la vista aún viene vacía.
   * En ese hueco derivamos los derechos de la suscripción para no enseñar
   * anuncios a alguien que acaba de pagar.
   *
   * Un fallo de red se propaga al servicio, que conserva de forma acotada el
   * último snapshot verificado. La monetización nunca puede impedir escribir,
   * pero tampoco convierte temporalmente a un Supporter en Free.
   */
  override async load(): Promise<EntitlementsSnapshot> {
    try {
      const [entitlementResult, subscriptionResult] = await Promise.all([
        supabase.from('my_entitlements').select('entitlement,source,expires_at'),
        supabase
          .from('subscriptions')
          .select('status,current_period_end')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (entitlementResult.error) throw entitlementResult.error;
      if (subscriptionResult.error) throw subscriptionResult.error;

      const subscription = mergePaidSubscriptionStatus(mapSubscription(subscriptionResult.data as SubscriptionRow | null),
        (entitlementResult.data ?? []) as EntitlementRow[]);
      const granted = new Set<Entitlement>();
      const entitlementExpiresAt: Partial<Record<Entitlement, number | null>> = {};

      for (const row of (entitlementResult.data ?? []) as EntitlementRow[]) {
        const entitlement = ENTITLEMENTS.find(known => known === row.entitlement);
        // Una fila con un valor que este cliente no conoce se ignora: una
        // versión antigua no debe romperse porque el servidor añada derechos.
        if (!entitlement) continue;
        const end = row.expires_at === null ? null : Date.parse(row.expires_at);
        if (end !== null && (!Number.isFinite(end) || end <= Date.now())) continue;
        granted.add(entitlement);
        const previous = entitlementExpiresAt[entitlement];
        entitlementExpiresAt[entitlement] = previous === null || end === null
          ? null : Math.max(previous ?? -Infinity, end);
      }

      if (granted.size === 0 && subscription) {
        for (const entitlement of resolveEntitlements(subscription)) {
          granted.add(entitlement);
          entitlementExpiresAt[entitlement] = subscription.currentPeriodEnd;
        }
      }

      return { entitlements: granted, subscription, entitlementExpiresAt };
    } catch (error) {
      logSupabaseError('entitlements.load', error);
      throw error;
    }
  }
}

/** UI summary from verified server rights; provider-specific renewal stays in billing.
 * Never authorizes a backend operation or invents additional entitlements. */
export function mergePaidSubscriptionStatus(base:Subscription|null,rows:readonly EntitlementRow[],now=Date.now()):Subscription|null{
  const ends=rows.filter(row=>row.source==='MERCADOPAGO'&&row.entitlement==='SUPPORTER_BADGE')
    .map(row=>row.expires_at?Date.parse(row.expires_at):NaN).filter(end=>Number.isFinite(end)&&end>now);
  if(!ends.length)return base;
  const otherEnd=base&&['ACTIVE','GRACE_PERIOD','CANCELED'].includes(base.status)?base.currentPeriodEnd??0:0;
  return {status:'ACTIVE',currentPeriodEnd:Math.max(...ends,otherEnd)};
}

function mapSubscription(row: SubscriptionRow | null): Subscription | null {
  if (!row) return null;

  const status = STATUSES.find(known => known === row.status);
  // Un estado desconocido se trata como sin acceso, nunca como acceso.
  if (!status) return { status: 'EXPIRED', currentPeriodEnd: null };

  const end = row.current_period_end ? Date.parse(row.current_period_end) : Number.NaN;
  return {
    status,
    currentPeriodEnd: Number.isFinite(end) ? end : null,
  };
}
