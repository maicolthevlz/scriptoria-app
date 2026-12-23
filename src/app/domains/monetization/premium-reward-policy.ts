/**
 * Las recompensas de quien paga.
 *
 * El defecto que corrige se ve en una línea de `ad-policy.service.ts`:
 *
 *   if (this.introPending || this.entitlements.adsFree()) return NO_REWARD;
 *
 * `adsFree()` es verdadero para Premium, así que un suscriptor que pulsaba
 * «reclamar» recibía exactamente nada. En la ruta de recompensas, **quien paga
 * quedaba peor que quien no paga**: el gratuito veía un anuncio y cobraba; el
 * suscriptor no veía anuncio y no cobraba.
 *
 * No es un olvido difícil de entender —quitar los anuncios y quitar lo que los
 * anuncios daban se escriben con el mismo `if`— pero para quien lo sufre es la
 * lectura más dañina posible de una suscripción: pagar le quitó algo.
 *
 * Esto decide **si** una reclamación directa procede. No concede nada: la
 * concesión vive en `grant_premium_reward`, server-side, por la misma razón que
 * el resto del dinero de Scriptoria. Un cliente modificado puede saltarse estas
 * comprobaciones; el servidor las repite y es el que cuenta.
 */

/** Cupo diario de reclamaciones directas para un suscriptor. */
export const PREMIUM_DAILY_CLAIM_LIMIT = 10;

export type PremiumClaimDecision =
  /** Procede: el servidor debe intentar la concesión. */
  | 'GRANT'
  /** No es suscriptor: le corresponde la vía publicitaria. */
  | 'NOT_PREMIUM'
  /** Ya reclamó esta recompensa en este período. */
  | 'ALREADY_CLAIMED'
  /** Agotó el cupo del día. */
  | 'DAILY_LIMIT_REACHED'
  /** Falta identidad o recompensa; no se puede decidir. */
  | 'INVALID';

export interface PremiumClaimRequest {
  readonly isPremium: boolean;
  readonly userId: string | null | undefined;
  readonly rewardId: string | null | undefined;
  /** Reclamaciones directas ya hechas hoy por esta cuenta. */
  readonly claimsToday: number;
  /** Períodos ya reclamados para ESTA recompensa. */
  readonly claimedPeriods: readonly string[];
  readonly now?: Date;
}

export interface PremiumClaimPlan {
  readonly decision: PremiumClaimDecision;
  /**
   * Clave de idempotencia. Misma cuenta, misma recompensa y mismo período dan
   * siempre la misma clave, de modo que un reintento tras una red caída no
   * concede dos veces. `null` cuando no procede.
   */
  readonly idempotencyKey: string | null;
  readonly periodKey: string | null;
  /** Mensaje para el escritor. Nunca técnico. */
  readonly message: string;
}

/**
 * El período de una recompensa directa: el día natural en UTC.
 *
 * UTC y no la zona del dispositivo a propósito. Con hora local, cruzar un huso
 * o cambiar el reloj del teléfono crea un «día nuevo» y con él una reclamación
 * extra. El servidor usa la misma referencia, así que ambos coinciden.
 */
export function premiumClaimPeriod(now: Date = new Date()): string {
  const safe = Number.isFinite(now.getTime()) ? now : new Date(0);
  return safe.toISOString().slice(0, 10);
}

/** Clave estable de idempotencia para una reclamación. */
export function premiumClaimKey(userId: string, rewardId: string, periodKey: string): string {
  return `premium:${userId}:${rewardId}:${periodKey}`;
}

/**
 * Decide si una reclamación directa procede.
 *
 * Pura y sin excepciones: se llama desde el camino de una pulsación del
 * escritor, y un error aquí convertiría «reclamar» en una pantalla rota.
 */
export function planPremiumClaim(request: PremiumClaimRequest): PremiumClaimPlan {
  const periodKey = premiumClaimPeriod(request.now ?? new Date());

  if (!request.isPremium) {
    return {
      decision: 'NOT_PREMIUM',
      idempotencyKey: null,
      periodKey,
      message: 'Esta recompensa se obtiene viendo un anuncio.',
    };
  }

  const userId = (request.userId ?? '').trim();
  const rewardId = (request.rewardId ?? '').trim();
  if (!userId || !rewardId) {
    return {
      decision: 'INVALID',
      idempotencyKey: null,
      periodKey,
      message: 'No se pudo identificar la recompensa. Vuelve a intentarlo.',
    };
  }

  if (request.claimedPeriods.includes(periodKey)) {
    return {
      decision: 'ALREADY_CLAIMED',
      idempotencyKey: premiumClaimKey(userId, rewardId, periodKey),
      periodKey,
      message: 'Ya reclamaste esta recompensa hoy. Vuelve mañana.',
    };
  }

  // El cupo es lo que impide que «sin anuncios» se convierta en «Tinta
  // infinita». Un suscriptor cobra sin ver publicidad, no sin límite.
  if (!Number.isFinite(request.claimsToday) || request.claimsToday >= PREMIUM_DAILY_CLAIM_LIMIT) {
    return {
      decision: 'DAILY_LIMIT_REACHED',
      idempotencyKey: null,
      periodKey,
      message: `Alcanzaste tus ${PREMIUM_DAILY_CLAIM_LIMIT} recompensas directas de hoy.`,
    };
  }

  return {
    decision: 'GRANT',
    idempotencyKey: premiumClaimKey(userId, rewardId, periodKey),
    periodKey,
    message: 'Recompensa incluida en tu suscripción.',
  };
}

/** Reclamaciones directas que le quedan hoy a un suscriptor. */
export function premiumClaimsRemaining(claimsToday: number): number {
  if (!Number.isFinite(claimsToday)) return 0;
  return Math.max(0, PREMIUM_DAILY_CLAIM_LIMIT - Math.max(0, Math.floor(claimsToday)));
}
