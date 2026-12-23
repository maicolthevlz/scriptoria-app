import { describe, expect, it } from 'vitest';

import { OfflineProfileCache } from './offline-profile-cache';

/**
 * Bug-2 — los temas y cosméticos no cargaban sin conexión.
 *
 * La causa no estaba en los temas: `RewardPersonalizationService` leía el
 * catálogo del servidor y **no guardaba nada**, así que sin red no había de
 * dónde leer. El panel y la identidad sí funcionaban offline porque usaban
 * esta misma caché; la personalización era el vecino que no la usaba.
 *
 * Estas pruebas fijan la sección nueva y, sobre todo, su barrera de dueño: la
 * caché deja **ver** lo que ya se tenía, nunca concede propiedad.
 */
function store(initial: Record<string, unknown> = {}) {
  const rows = new Map<string, unknown>(Object.entries(initial));
  return {
    rows,
    async get(userId: string, kind: string, id: string) {
      return rows.get(`${userId}:${kind}:${id}`) ?? null;
    },
    async put(entries: readonly { key: string }[]) {
      for (const entry of entries) rows.set(entry.key, entry);
    },
  };
}

function cacheWith(target: ReturnType<typeof store>): OfflineProfileCache {
  const cache = Object.create(OfflineProfileCache.prototype) as OfflineProfileCache;
  Object.assign(cache, { store: target });
  return cache;
}

const OWNER = 'user-1';

function library(ownerId: string = OWNER) {
  return {
    definitions: [{ id: 'theme-aurora' }],
    unlocked: [{ userId: ownerId, rewardId: 'theme-aurora' }],
    equipped: { THEME: 'theme-aurora' },
  };
}

describe('catálogo de recompensas en la caché de perfil', () => {
  it('guarda y devuelve el catálogo de su dueño', async () => {
    const target = store();
    const cache = cacheWith(target);
    await cache.write(OWNER, 'library', library() as never);

    const read = await cache.read(OWNER, 'library');
    expect(read?.value).toMatchObject({ equipped: { THEME: 'theme-aurora' } });
  });

  it('RECHAZA un catálogo cuyos desbloqueos son de otra cuenta', async () => {
    // El disco es del dispositivo, no de la sesión. Sin esta barrera, quien
    // inicie sesión después heredaría los cosméticos del anterior.
    const target = store();
    const cache = cacheWith(target);
    await cache.write(OWNER, 'library', library('otra-cuenta') as never);

    expect(target.rows.size).toBe(0);
  });

  it('no devuelve a una cuenta lo guardado por otra', async () => {
    const target = store();
    const cache = cacheWith(target);
    await cache.write(OWNER, 'library', library() as never);

    expect(await cache.read('user-2', 'library')).toBeNull();
  });

  it('rechaza una forma incompleta en lugar de pintar un catálogo roto', async () => {
    const target = store();
    const cache = cacheWith(target);
    for (const broken of [{}, { definitions: [] }, { definitions: [], unlocked: [] }]) {
      await cache.write(OWNER, 'library', broken as never);
    }
    expect(target.rows.size).toBe(0);
  });

  it('acepta una cuenta sin nada desbloqueado todavía', async () => {
    const target = store();
    const cache = cacheWith(target);
    await cache.write(OWNER, 'library', { definitions: [], unlocked: [], equipped: {} } as never);
    expect(await cache.read(OWNER, 'library')).not.toBeNull();
  });

  it('no lanza cuando el almacén falla: es una pista, no una escritura crítica', async () => {
    const broken = {
      async get() { throw new Error('disco'); },
      async put() { throw new Error('disco'); },
    };
    const cache = cacheWith(broken as never);
    await expect(cache.write(OWNER, 'library', library() as never)).resolves.toBeUndefined();
    await expect(cache.read(OWNER, 'library')).resolves.toBeNull();
  });
});
