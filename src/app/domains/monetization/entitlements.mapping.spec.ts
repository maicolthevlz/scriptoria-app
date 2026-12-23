import { describe, expect, it } from 'vitest';
import { Entitlement, Subscription, resolveEntitlements } from './entitlements.models';

/**
 * El repositorio traduce filas de Supabase al contrato puro. Estas pruebas
 * fijan las reglas de esa traducción sin necesitar red: replican exactamente
 * las decisiones que toma `SupabaseEntitlementsRepository`.
 */

const ENTITLEMENTS: readonly Entitlement[] = [
  'ADS_FREE',
  'WRITING_INTELLIGENCE_FULL',
  'MEDIA_FREEDOM',
  'SUPPORTER_THEMES',
  'SUPPORTER_BADGE',
  'EXTENDED_VERSION_HISTORY',
  'PREMIUM_FILE_STORAGE',
];

/** Réplica de la traducción de filas del repositorio. */
function mapRows(rows: readonly { entitlement: string }[]): Set<Entitlement> {
  const granted = new Set<Entitlement>();
  for (const row of rows) {
    const known = ENTITLEMENTS.find(value => value === row.entitlement);
    if (known) granted.add(known);
  }
  return granted;
}

const NOW = 1_800_000_000_000;

describe('entitlement row mapping', () => {
  it('keeps the entitlements it recognises', () => {
    const granted = mapRows([{ entitlement: 'ADS_FREE' }, { entitlement: 'MEDIA_FREEDOM' }]);
    expect([...granted].sort()).toEqual(['ADS_FREE', 'MEDIA_FREEDOM']);
  });

  it('ignores an entitlement this client version does not know', () => {
    // El servidor puede añadir derechos antes de que la app se actualice; una
    // versión antigua debe ignorarlos, no romperse.
    const granted = mapRows([{ entitlement: 'TIME_TRAVEL' }, { entitlement: 'ADS_FREE' }]);
    expect(granted.has('ADS_FREE')).toBe(true);
    expect(granted.size).toBe(1);
  });

  it('grants nothing for an empty view', () => {
    expect(mapRows([]).size).toBe(0);
  });
});

describe('subscription fallback', () => {
  it('derives entitlements while the view has not caught up', () => {
    // Ventana real: la compra ya se verificó y la suscripción está ACTIVE,
    // pero las filas de derechos aún no están escritas. No podemos enseñar
    // anuncios a alguien que acaba de pagar.
    const subscription: Subscription = { status: 'ACTIVE', currentPeriodEnd: NOW + 86_400_000 };
    const derived = resolveEntitlements(subscription, [], NOW);
    expect(derived.has('ADS_FREE')).toBe(true);
    expect(derived.has('SUPPORTER_BADGE')).toBe(true);
  });

  it('does not invent access when the subscription is expired', () => {
    const subscription: Subscription = { status: 'EXPIRED', currentPeriodEnd: NOW - 1 };
    expect(resolveEntitlements(subscription, [], NOW).size).toBe(0);
  });

  it('treats an unknown status as no access, never as access', () => {
    // El repositorio degrada un estado desconocido a EXPIRED. Comprobamos que
    // esa degradación no concede nada.
    const degraded: Subscription = { status: 'EXPIRED', currentPeriodEnd: null };
    expect(resolveEntitlements(degraded, [], NOW).size).toBe(0);
  });

  it('treats an unparseable period end as no period at all', () => {
    const subscription: Subscription = { status: 'CANCELED', currentPeriodEnd: null };
    // CANCELED sin periodo pagado conocido no puede conservar acceso.
    expect(resolveEntitlements(subscription, [], NOW).size).toBe(0);
  });
});
