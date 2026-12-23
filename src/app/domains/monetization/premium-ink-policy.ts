/**
 * La Tinta incluida en la suscripción.
 *
 * La decisión que gobierna todo lo demás: **el período es el de cobro, no el
 * mes natural**. Con mes natural, quien se suscribe el día 28 cobraría dos
 * veces en cuatro días. Con el ciclo de facturación, cobra una vez por cada
 * ciclo que paga.
 *
 * Esto decide; no concede. La concesión vive en `claim_premium_monthly_ink`,
 * que mueve el saldo a través de `grant_ink_server` —la economía que ya
 * existía— porque dos vías de Tinta serían dos verdades sobre cuánta tiene un
 * escritor.
 */

export const DEFAULT_PREMIUM_MONTHLY_INK = 2_000;

export type PremiumInkDecision =
  | 'CLAIM'
  | 'NOT_PREMIUM'
  | 'ALREADY_GRANTED';

export interface PremiumInkRequest {
  readonly status: string | null | undefined;
  /** Fin del período pagado, en ISO. Puede faltar según la pasarela. */
  readonly currentPeriodEnd: string | null | undefined;
  /** Períodos por los que esta cuenta ya recibió su Tinta. */
  readonly grantedPeriods: readonly string[];
  readonly now?: Date;
}

export interface PremiumInkPlan {
  readonly decision: PremiumInkDecision;
  readonly periodKey: string | null;
  readonly message: string;
}

/**
 * Estados que conservan el beneficio.
 *
 * `GRACE_PERIOD` entra a propósito: un cobro que el banco reintenta no puede
 * retirarle nada a quien ya pagó el período. Y una cancelación tampoco retira
 * el ciclo en curso — eso se refleja en que `CANCELED` con período vigente
 * sigue teniendo `currentPeriodEnd` en el futuro.
 */
const PAYING_STATUSES: ReadonlySet<string> = new Set(['ACTIVE', 'GRACE_PERIOD', 'CANCELED']);

/**
 * La clave del ciclo.
 *
 * Se deriva del fin de período porque es el único dato que avanza exactamente
 * una vez por renovación cobrada. Sin fecha verificable no se propone una
 * concesión: el mes natural no demuestra que se haya pagado otro ciclo.
 */
export function premiumInkPeriodKey(
  currentPeriodEnd: string | null | undefined,
): string | null {
  if (typeof currentPeriodEnd === 'string') {
    const parsed = Date.parse(currentPeriodEnd);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  }
  return null;
}

/** Decide si corresponde reclamar la Tinta del ciclo vigente. */
export function planPremiumInkClaim(request: PremiumInkRequest): PremiumInkPlan {
  const now = request.now ?? new Date();
  const periodKey = premiumInkPeriodKey(request.currentPeriodEnd);

  const status = (request.status ?? '').trim().toUpperCase();
  const endsAt = typeof request.currentPeriodEnd === 'string' ? Date.parse(request.currentPeriodEnd) : Number.NaN;
  const periodStillPaid = Number.isFinite(endsAt) && endsAt > now.getTime();

  if (!PAYING_STATUSES.has(status) || !periodStillPaid || !periodKey) {
    return {
      decision: 'NOT_PREMIUM',
      periodKey: null,
      message: 'La Tinta mensual se incluye con la suscripción activa.',
    };
  }

  if (request.grantedPeriods.includes(periodKey)) {
    return {
      decision: 'ALREADY_GRANTED',
      periodKey,
      message: 'Ya recibiste la Tinta de este período. La próxima llega con tu renovación.',
    };
  }

  return {
    decision: 'CLAIM',
    periodKey,
    message: 'Tinta incluida en tu suscripción.',
  };
}

/**
 * Si una cancelación debe retirar la Tinta ya concedida.
 *
 * Siempre `false`, y existe como función para que la respuesta esté escrita y
 * probada en vez de implícita. Quien pagó un ciclo se queda con lo de ese
 * ciclo; retirarlo sería cobrarle por algo y quitárselo después. Lo que la
 * cancelación detiene son las concesiones **futuras**.
 */
export function cancellationRevokesGrantedInk(): boolean {
  return false;
}
