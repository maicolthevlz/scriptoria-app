import {uiText} from '../../shared/i18n/ui-locale';
import type { Entitlement } from './entitlements.models';

/**
 * Definición de producto que puede consumir la interfaz sin decidir permisos.
 *
 * La suscripción real se verifica en el servidor. Este catálogo solamente
 * describe qué se puede comunicar y qué entitlement debe consultar un gate
 * de interfaz. Una futura opción anual queda modelada, pero no se publica ni
 * se puede comprar hasta que Play Console y el servidor la configuren.
 */
export type SupporterBillingCadence = 'MONTHLY' | 'ANNUAL';
export type SupporterBenefitReadiness = 'VERIFIED' | 'PARTIAL' | 'UI_ONLY' | 'NOT_IMPLEMENTED';

export type SupporterGate =
  | 'AD_FREE_EXPERIENCE'
  | 'UNLIMITED_CHARACTER_MEDIA'
  | 'SUPPORTER_IDENTITY'
  | 'ADVANCED_WRITING_INTELLIGENCE'
  | 'SUPPORTER_THEME_CATALOG'
  | 'EXTENDED_VERSION_HISTORY'
  | 'PREMIUM_FILE_STORAGE';

export interface SupporterBenefit {
  readonly gate: SupporterGate;
  readonly entitlement: Entitlement;
  /** Estado real del flujo completo, no solo de una pantalla o una tabla. */
  readonly readiness: SupporterBenefitReadiness;
  /** Texto que puede enseñarse únicamente cuando `readiness` es VERIFIED. */
  readonly verifiedLabel: string;
  /** Nota interna para evitar convertir un entitlement reservado en promesa. */
  readonly implementationNote: string;
}

export interface SupporterBillingOption {
  readonly cadence: SupporterBillingCadence;
  readonly availability: 'CURRENT_TARGET' | 'RESERVED';
  /** El precio se toma de la tienda cuando la opción se publique. */
  readonly targetPriceUsd: number | null;
}

export const SUPPORTER_PRODUCT = {
  id: 'supporter',
  displayName: 'Scriptoria Supporter',
  monthly: {
    cadence: 'MONTHLY',
    availability: 'CURRENT_TARGET',
    targetPriceUsd: 7.99,
  } satisfies SupporterBillingOption,
  annual: {
    cadence: 'ANNUAL',
    availability: 'RESERVED',
    targetPriceUsd: null,
  } satisfies SupporterBillingOption,
  benefits: [
    {
      gate: 'AD_FREE_EXPERIENCE',
      entitlement: 'ADS_FREE',
      readiness: 'VERIFIED',
      verifiedLabel: 'Sin anuncios en las superficies monetizables',
      implementationNote: 'AdSlot e interstitials no solicitan al proveedor con ADS_FREE.',
    },
    {
      gate: 'UNLIMITED_CHARACTER_MEDIA',
      entitlement: 'MEDIA_FREEDOM',
      readiness: 'VERIFIED',
      verifiedLabel: 'Sin límite de retratos para personajes',
      implementationNote: 'La cuota se aplica también en PostgreSQL, no solo en la interfaz.',
    },
    {
      gate: 'SUPPORTER_IDENTITY',
      entitlement: 'SUPPORTER_BADGE',
      readiness: 'VERIFIED',
      verifiedLabel: 'Insignia cosmética Supporter',
      implementationNote: 'Es identidad visual; nunca un rol ni una autorización.',
    },
    {
      gate: 'ADVANCED_WRITING_INTELLIGENCE',
      entitlement: 'WRITING_INTELLIGENCE_FULL',
      readiness: 'NOT_IMPLEMENTED',
      verifiedLabel: '',
      implementationNote: 'Entitlement reservado: el motor aún no aplica una cuota/gate avanzado.',
    },
    {
      gate: 'SUPPORTER_THEME_CATALOG',
      entitlement: 'SUPPORTER_THEMES',
      readiness: 'NOT_IMPLEMENTED',
      verifiedLabel: '',
      implementationNote: 'Los temas de recompensas existen, pero no hay un catálogo exclusivo Supporter.',
    },
    {
      gate: 'EXTENDED_VERSION_HISTORY',
      entitlement: 'EXTENDED_VERSION_HISTORY',
      readiness: 'NOT_IMPLEMENTED',
      verifiedLabel: '',
      implementationNote: 'El historial básico es Free; aún no hay retención extendida separada.',
    },
    {
      gate: 'PREMIUM_FILE_STORAGE',
      entitlement: 'PREMIUM_FILE_STORAGE',
      readiness: 'PARTIAL',
      verifiedLabel: '',
      implementationNote: 'Security and domain are ready; R2 infrastructure is intentionally not provisioned yet.',
    },
  ] as const satisfies readonly SupporterBenefit[],
} as const;

export function entitlementForSupporterGate(gate: SupporterGate): Entitlement {
  const benefit = SUPPORTER_PRODUCT.benefits.find(candidate => candidate.gate === gate);
  if (!benefit) {
    throw new Error(`Unknown Supporter gate: ${gate}`);
  }
  return benefit.entitlement;
}

/** Sólo los beneficios que superaron el flujo entero pueden promocionarse. */
export function verifiedSupporterBenefitLabels(): readonly string[] {
  return SUPPORTER_PRODUCT.benefits
    .filter(benefit => benefit.readiness === 'VERIFIED')
    .map(benefit => uiText(benefit.verifiedLabel));
}

export function hasSupporterGate(
  entitlements: ReadonlySet<Entitlement>,
  gate: SupporterGate,
): boolean {
  return entitlements.has(entitlementForSupporterGate(gate));
}
