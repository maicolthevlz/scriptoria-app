/**
 * Un repositorio abstracto sin emparejar no rompe la compilación: revienta en
 * tiempo de ejecución con NG0201, al construir la primera página que lo
 * inyecta, y el router se lo traga cayendo al comodín. Ya ha pasado. Esta
 * prueba comprueba la lista, que es donde se olvida.
 */

import { describe, expect, it } from 'vitest';

import { ENTITY_DATA_PROVIDERS } from './entity.providers';
import { ChallengeContextRepository } from './repositories/challenge-context.repository';
import { PremiumFileStoragePort } from '../domains/files/premium-file-storage.port';

function provided(token: unknown): boolean {
  return ENTITY_DATA_PROVIDERS.some(
    provider => typeof provider === 'object' && provider !== null && 'provide' in provider && provider.provide === token,
  );
}

describe('los proveedores de datos', () => {
  it('emparejan el repositorio de contexto de retos', () => {
    expect(provided(ChallengeContextRepository)).toBe(true);
    expect(provided(PremiumFileStoragePort)).toBe(true);
  });

  it('no dejan ninguna entrada sin implementación', () => {
    for (const provider of ENTITY_DATA_PROVIDERS) {
      expect(provider).toHaveProperty('useExisting');
      expect((provider as { useExisting: unknown }).useExisting).toBeTruthy();
    }
  });
});
