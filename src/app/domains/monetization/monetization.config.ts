/* ═══════════════════════════════════════════════════════════════════
   SCRIPTORIA — CONFIGURACIÓN CENTRAL DE MONETIZACIÓN

   Valores de producto compartidos con la configuración remota y el backend.
   Si los límites aparecen dentro de un componente, el valor deja de
   poder cambiarse sin recompilar criterio de producto disperso.

   Pensado para que un Remote Config lo sobrescriba más adelante: la forma es
   un objeto plano y `resolveMonetizationConfig()` acepta un parche parcial.
   ═══════════════════════════════════════════════════════════════════ */

export interface MonetizationConfig {
  /** Retratos de personaje gratuitos por proyecto. */
  readonly freeCharacterImageSlots: number;
  /** Cargas que concede una recompensa de imagen: una por anuncio validado. */
  readonly rewardedImageSlots: number;
  /** Minutos mínimos entre intersticiales. */
  readonly interstitialCooldownMinutes: number;
  /** Análisis costosos gratuitos por día. */
  readonly writingIntelligenceFreeQuota: number;
  /** Análisis que concede una recompensa. */
  readonly rewardedScanAmount: number;
  /** Duración de un cosmético probado con recompensa. */
  readonly temporaryThemeHours: number;
  /** Proyectos reales antes de permitir un nativo en la biblioteca. */
  readonly projectsBeforeLibraryAd: number;
  /** Ventana máxima para conservar en UI un entitlement ya verificado sin red. */
  readonly entitlementOfflineGraceHours: number;
}

/**
 * Valores iniciales. Conservadores a propósito: es más fácil subir la presión
 * publicitaria con datos que recuperar a alguien que se fue por exceso.
 */
export const DEFAULT_MONETIZATION_CONFIG: MonetizationConfig = {
  freeCharacterImageSlots: 3,
  rewardedImageSlots: 1,
  interstitialCooldownMinutes: 24 * 60,
  writingIntelligenceFreeQuota: 3,
  rewardedScanAmount: 2,
  temporaryThemeHours: 24,
  projectsBeforeLibraryAd: 4,
  entitlementOfflineGraceHours: 72,
};

/** Aplica un parche remoto descartando valores inválidos en lugar de romper. */
export function resolveMonetizationConfig(
  patch: Partial<Record<keyof MonetizationConfig, unknown>> = {},
): MonetizationConfig {
  const resolved = { ...DEFAULT_MONETIZATION_CONFIG };

  for (const key of Object.keys(resolved) as (keyof MonetizationConfig)[]) {
    const value = patch[key];
    // Un config remoto corrupto nunca debe poder poner el límite a 0 y
    // bloquear al usuario, ni a negativo y descuadrar los cálculos.
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      (resolved as Record<string, number>)[key] = Math.floor(value);
    }
  }
  return resolved;
}
