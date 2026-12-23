import { MonetizationConfig } from './monetization.config';
import { hasSupporterGate } from './supporter-product.models';

/* ═══════════════════════════════════════════════════════════════════
   ENTITLEMENTS

   User → Subscription → Entitlements → Features.

   El cliente CONSUME derechos; no los decide. Estas funciones son puras y
   sirven para pintar la interfaz sin parpadeos, pero la fuente autoritativa
   es siempre el servidor: nada aquí debe usarse para autorizar una escritura.

   «Supporter» es solo una etiqueta. El identificador interno es
   `supporter`, y ningún permiso del sistema cuelga de un texto visible.
   ═══════════════════════════════════════════════════════════════════ */

export type Entitlement =
  | 'ADS_FREE'
  | 'WRITING_INTELLIGENCE_FULL'
  | 'MEDIA_FREEDOM'
  | 'SUPPORTER_THEMES'
  | 'SUPPORTER_BADGE'
  | 'EXTENDED_VERSION_HISTORY'
  | 'PREMIUM_FILE_STORAGE';

export type SubscriptionStatus =
  | 'ACTIVE'
  | 'GRACE_PERIOD'
  | 'CANCELED'
  | 'EXPIRED'
  | 'PAYMENT_FAILED'
  | 'PENDING';

/** Etiqueta cosmética. Nunca un rol ni un permiso. */
export const SUPPORTER_LABEL = 'Supporter';

export interface Subscription {
  readonly status: SubscriptionStatus;
  /** Fin del periodo pagado, en epoch ms. Null si nunca hubo suscripción. */
  readonly currentPeriodEnd: number | null;
}

/** Beneficio temporal ganado con una recompensa (probar un tema, p. ej.). */
export interface TemporaryGrant {
  readonly entitlement: Entitlement;
  readonly expiresAt: number;
}

/** Recompensa ya aplicada. La clave hace el otorgamiento idempotente. */
export interface AppliedReward {
  readonly rewardKey: string;
  readonly slots: number;
}

const SUPPORTER_ENTITLEMENTS: readonly Entitlement[] = [
  'ADS_FREE',
  'WRITING_INTELLIGENCE_FULL',
  'MEDIA_FREEDOM',
  'SUPPORTER_THEMES',
  'SUPPORTER_BADGE',
  'EXTENDED_VERSION_HISTORY',
  'PREMIUM_FILE_STORAGE',
];

/**
 * Estados que dan acceso pagado.
 *
 * `GRACE_PERIOD` mantiene el acceso: el cobro falló pero la tienda sigue
 * reintentando, y cortarle la experiencia a alguien que ya pagó por un
 * problema de su banco es la peor forma de perderlo.
 *
 * `CANCELED` conserva el acceso hasta el fin del periodo ya pagado.
 */
export function resolveEntitlements(
  subscription: Subscription | null,
  temporary: readonly TemporaryGrant[] = [],
  now: number = Date.now(),
): ReadonlySet<Entitlement> {
  const granted = new Set<Entitlement>();

  if (subscription) {
    const { status, currentPeriodEnd } = subscription;
    const withinPaidPeriod = currentPeriodEnd !== null && Number.isFinite(currentPeriodEnd) && currentPeriodEnd > now;
    const paid = withinPaidPeriod &&
      (status === 'ACTIVE' || status === 'GRACE_PERIOD' || status === 'CANCELED');

    if (paid) for (const entitlement of SUPPORTER_ENTITLEMENTS) granted.add(entitlement);
  }

  for (const grant of temporary) {
    if (grant.expiresAt > now) granted.add(grant.entitlement);
  }
  return granted;
}

export function isSupporter(subscription: Subscription | null, now: number = Date.now()): boolean {
  return hasSupporterGate(resolveEntitlements(subscription, [], now), 'SUPPORTER_IDENTITY');
}

export function hasEntitlement(
  entitlements: ReadonlySet<Entitlement>,
  entitlement: Entitlement,
): boolean {
  return entitlements.has(entitlement);
}

/**
 * Permite conservar una lectura de derechos ya confirmada mientras vuelve la
 * red, sin convertirla en un permiso permanente. Esta función sólo protege
 * gates de interfaz: las escrituras sensibles siguen comprobándose en el
 * servidor/RLS.
 */
export function canUseCachedEntitlements(
  verifiedAt: number | null,
  config: Pick<MonetizationConfig, 'entitlementOfflineGraceHours'>,
  now: number = Date.now(),
): boolean {
  if (verifiedAt === null || !Number.isFinite(verifiedAt) || now < verifiedAt) return false;
  const graceMs = Math.max(0, config.entitlementOfflineGraceHours) * 60 * 60_000;
  return now - verifiedAt < graceMs;
}

/* ── Espacios de imagen ───────────────────────────────────────────── */

export interface ImageSlotState {
  readonly used: number;
  readonly total: number;
  readonly remaining: number;
  /** Sin espacio y sin derecho: procede ofrecer una recompensa. */
  readonly rewardAvailable: boolean;
  readonly unlimited: boolean;
}

/**
 * Espacios de retrato de un proyecto.
 *
 * Nunca devuelve un estado que implique borrar nada: si Supporter caduca con
 * 20 imágenes subidas, `used` sigue siendo 20 y simplemente no se pueden
 * añadir más. El contenido del usuario es suyo.
 */
export function resolveImageSlots(
  used: number,
  rewards: readonly AppliedReward[],
  entitlements: ReadonlySet<Entitlement>,
  config: MonetizationConfig,
): ImageSlotState {
  const safeUsed = Math.max(0, Math.floor(used));

  if (hasSupporterGate(entitlements, 'UNLIMITED_CHARACTER_MEDIA')) {
    return {
      used: safeUsed,
      total: Number.POSITIVE_INFINITY,
      remaining: Number.POSITIVE_INFINITY,
      rewardAvailable: false,
      unlimited: true,
    };
  }

  // Cada clave cuenta una sola vez: repetir la misma recompensa no duplica.
  const applied = new Map(rewards.map(reward => [reward.rewardKey, reward] as const));
  const earned = [...applied.values()].reduce((sum, reward) => sum + Math.max(0, reward.slots), 0);

  const total = config.freeCharacterImageSlots + earned;
  const remaining = Math.max(0, total - safeUsed);

  return {
    used: safeUsed,
    total,
    remaining,
    rewardAvailable: remaining === 0,
    unlimited: false,
  };
}

/* ── Publicidad ───────────────────────────────────────────────────── */

/**
 * Un placement solo se pide si NO hay derecho a experiencia limpia. Con
 * `ADS_FREE` no se renderiza hueco ni se solicita nada al proveedor.
 */
export function shouldRequestAds(entitlements: ReadonlySet<Entitlement>): boolean {
  return !hasSupporterGate(entitlements, 'AD_FREE_EXPERIENCE');
}

/**
 * Writer Mode es sagrado y jamás lleva publicidad, así que no aparece aquí:
 * la lista es exhaustiva a propósito y no incluye ninguna superficie de
 * escritura, autoguardado, onboarding, auth, export ni error.
 */
/**
 * Where funding may appear.
 *
 * `_NATIVE` placements are browsing surfaces: the reader is scanning a list,
 * not writing. `_INTERSTITIAL` placements are boundaries between tasks, never
 * interruptions inside one.
 *
 * The manuscript editor, reader mode and anything shown during autosave or
 * sync are deliberately absent and must stay that way. An ad there costs a
 * writer, which is worth more than any impression.
 */
export type AdPlacement =
  | 'HOME_NATIVE'
  | 'LIBRARY_NATIVE'
  | 'VAULT_NATIVE'
  | 'STATS_NATIVE'
  | 'ACHIEVEMENTS_NATIVE'
  | 'IDEAS_NATIVE'
  | 'SEARCH_NATIVE'
  | 'ARCHIVE_NATIVE'
  | 'SESSION_END_INTERSTITIAL'
  | 'PROJECT_CREATED_INTERSTITIAL'
  | 'CHAPTER_COMPLETED_INTERSTITIAL';

/**
 * Opt-in rewarded placements. Each one must trade something the reader
 * actually wants for the time they spend, and the grant is always settled
 * server-side from the provider callback — never from the client saying so.
 */
/*
 * Chapter images are deliberately absent. Their three-per-chapter ceiling is
 * structural and enforced by a database trigger, so letting an ad lift it
 * would turn advertising into an authorisation bypass. Rewarded slots stay
 * scoped to character galleries, where the limit is a quota rather than a rule.
 */
export const REWARDED_PLACEMENTS = [
  'REWARD_UNLOCK',
  'IMAGE_UPLOAD',
  'CHARACTER_MEDIA_SLOTS',
  'COSMETIC_UNLOCK',
  'STREAK_RECOVERY',
  'EXPORT_UNLOCK',
  'ROULETTE_SPIN',
] as const;

export type RewardedPlacement = typeof REWARDED_PLACEMENTS[number];

export function canShowInterstitial(
  entitlements: ReadonlySet<Entitlement>,
  lastShownAt: number | null,
  config: MonetizationConfig,
  now: number = Date.now(),
): boolean {
  if (!shouldRequestAds(entitlements)) return false;
  if (lastShownAt === null) return true;
  return now - lastShownAt >= config.interstitialCooldownMinutes * 60_000;
}
