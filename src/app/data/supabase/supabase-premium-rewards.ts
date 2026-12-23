import { supabase } from '../../core/services';
import {
  PREMIUM_DAILY_CLAIM_LIMIT,
  type PremiumClaimDecision,
} from '../../domains/monetization/premium-reward-policy';

/**
 * El puente con la autoridad del servidor.
 *
 * Deliberadamente delgado. Toda la decisión �?"si es suscriptor, si ya reclamó
 * hoy, si le queda cupo�?" se toma en `grant_premium_reward`, porque este fichero
 * corre en un teléfono ajeno y lo único que puede garantizar es cómo se
 * presenta la respuesta.
 *
 * `premium-reward-policy.ts` repite esas mismas reglas en el cliente, pero para
 * otra cosa: para poder decir «te quedan tres» sin preguntar, y para no gastar
 * una llamada en una reclamación que ya se sabe rechazada. Si las dos
 * discrepan, manda el servidor.
 */

export interface PremiumClaimResult {
  readonly granted: boolean;
  readonly reason: PremiumClaimDecision | 'GRANTED' | 'UNAVAILABLE';
  readonly message: string;
  readonly periodKey: string | null;
  readonly rewardKey: string | null;
  readonly usedToday: number | null;
  readonly dailyLimit: number;
}

const MESSAGES: Readonly<Record<string, string>> = {
  GRANTED: 'Recompensa incluida en tu suscripción.',
  ALREADY_CLAIMED: 'Ya reclamaste esta recompensa hoy. Vuelve mañana.',
  DAILY_LIMIT_REACHED: 'Alcanzaste tus recompensas directas de hoy.',
  NOT_PREMIUM: 'Esta recompensa se obtiene viendo un anuncio.',
  INVALID: 'No se pudo identificar la recompensa. Vuelve a intentarlo.',
  UNAVAILABLE: 'No se pudo reclamar tu recompensa ahora. Inténtalo de nuevo.',
};

/** Pide la concesión. No lanza: un rechazo es una respuesta, no un error. */
export async function claimPremiumReward(
  rewardId: string,
  amount = 0,
): Promise<PremiumClaimResult> {
  try {
    const { data, error } = await supabase.rpc('grant_premium_reward', {
      target_reward_id: rewardId,
      target_amount: amount,
    });
    if (error || !data || typeof data !== 'object') return unavailable();
    return parse(data as Record<string, unknown>);
  } catch {
    return unavailable();
  }
}

/** Cuánto le queda hoy a este suscriptor. Para la interfaz, no para decidir. */
export async function premiumRewardStatus(): Promise<{
  readonly usedToday: number;
  readonly dailyLimit: number;
  readonly claimedToday: readonly string[];
} | null> {
  try {
    const { data, error } = await supabase.rpc('premium_reward_status');
    if (error || !data || typeof data !== 'object') return null;
    const row = data as Record<string, unknown>;
    return {
      usedToday: integer(row['usedToday']) ?? 0,
      dailyLimit: integer(row['dailyLimit']) ?? PREMIUM_DAILY_CLAIM_LIMIT,
      claimedToday: Array.isArray(row['claimedToday'])
        ? row['claimedToday'].filter((item): item is string => typeof item === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

function parse(row: Record<string, unknown>): PremiumClaimResult {
  const granted = row['granted'] === true;
  const reason = typeof row['reason'] === 'string' ? row['reason'] : 'UNAVAILABLE';
  const dailyLimit = integer(row['dailyLimit']) ?? PREMIUM_DAILY_CLAIM_LIMIT;
  // El cupo se nombra en el mensaje solo cuando el servidor lo ha dicho: una
  // cifra inventada en un aviso es tan falsa como una concesión inventada.
  const message = reason === 'DAILY_LIMIT_REACHED'
    ? `Alcanzaste tus ${dailyLimit} recompensas directas de hoy.`
    : MESSAGES[reason] ?? MESSAGES['UNAVAILABLE']!;
  return {
    granted,
    reason: reason as PremiumClaimResult['reason'],
    message,
    periodKey: typeof row['periodKey'] === 'string' ? row['periodKey'] : null,
    rewardKey: typeof row['rewardKey'] === 'string' ? row['rewardKey'] : null,
    usedToday: integer(row['usedToday']),
    dailyLimit,
  };
}

function unavailable(): PremiumClaimResult {
  return {
    granted: false,
    reason: 'UNAVAILABLE',
    message: MESSAGES['UNAVAILABLE']!,
    periodKey: null,
    rewardKey: null,
    usedToday: null,
    dailyLimit: PREMIUM_DAILY_CLAIM_LIMIT,
  };
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
}

