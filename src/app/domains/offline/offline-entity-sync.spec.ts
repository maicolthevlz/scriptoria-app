import { describe, expect, it, vi } from 'vitest';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { QuickIdeaSyncRepository } from '../../data/repositories/quick-idea-sync.repository';
import { OfflineQueueItem, OfflineRecord } from './offline.models';
import { OfflineStoreService } from './offline-store.service';
import { OfflineSyncService } from './offline-sync.service';

/**
 * Las fichas escritas sin conexión.
 *
 * Lo que se prueba aquí no es que «suba»: es que suba **sin destruir nada**.
 * Una ficha creada en un avión tiene que llegar con el id que ya llevaba, y
 * una corregida tiene que llevarse solo lo que el escritor tocó, porque puede
 * haber otro dispositivo que rellenó otro campo mientras tanto.
 */

function queueItem(localId: string, operation: 'UPSERT' | 'DELETE' = 'UPSERT'): OfflineQueueItem {
  return {
    id: localId,
    localId,
    userId: 'writer',
    projectId: 'project-id',
    operation,
    force: false,
    createdAt: '2026-08-26T10:00:00.000Z',
  };
}

function entityRecord(payload: Record<string, unknown>, overrides: Partial<OfflineRecord> = {}): OfflineRecord {
  return {
    localId: 'local-sheet',
    userId: 'writer',
    projectId: 'project-id',
    remoteId: 'entity-id',
    kind: 'ENTITY_SHEET',
    title: 'Roiz',
    payload,
    baseVersion: null,
    serverUpdatedAt: '2026-08-26T11:00:00.000Z',
    syncState: 'PENDING',
    lastError: null,
    updatedAt: '2026-08-26T10:00:00.000Z',
    ...overrides,
  };
}

function storeFor(record: OfflineRecord, item: OfflineQueueItem) {
  return {
    queue: vi.fn().mockResolvedValue([item]),
    mediaUploads: vi.fn().mockResolvedValue([]),
    get: vi.fn().mockResolvedValue(record),
    enqueue: vi.fn().mockResolvedValue(record),
    markSynced: vi.fn().mockResolvedValue(undefined),
    markConflict: vi.fn().mockResolvedValue(undefined),
    returnToLocal: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
}

function serviceWith(store: unknown, entities: unknown): OfflineSyncService {
  const service = new OfflineSyncService(
    store as OfflineStoreService,
    {} as DocumentRepository as never,
    entities as EntityRepository as never,
    {} as QuickIdeaSyncRepository,
  );
  vi.spyOn(service, 'initialize').mockResolvedValue();
  service.online.set(true);
  return service;
}

describe('fichas escritas sin conexión', () => {
  it('crea la ficha con el id que ya llevaba', async () => {
    const record = entityRecord({
      isNew: true,
      patch: {
        entityTypeId: 'type-character',
        typeKey: 'CHARACTER',
        name: 'Roiz',
        summary: 'Capitana',
        data: { edad: 41 },
      },
    });
    const store = storeFor(record, queueItem('local-sheet'));
    const entities = {
      create: vi.fn().mockResolvedValue({ id: 'entity-id', updatedAt: new Date('2026-08-26T11:00:00.000Z') }),
      ensureSystemType: vi.fn(),
      get: vi.fn(),
      update: vi.fn(),
    };

    const result = await serviceWith(store, entities).syncProject('project-id');

    expect(result).toEqual({ synced: 1, conflicts: 0, deferred: 0 });
    // Con el id del cliente: si el servidor asignara otro, los enlaces y las
    // menciones escritas sin red apuntarían a un personaje que no existe.
    expect(entities.create).toHaveBeenCalledWith(expect.objectContaining({
      id: 'entity-id',
      entityTypeId: 'type-character',
      typeKey: 'CHARACTER',
      name: 'Roiz',
    }));
    // El tipo venía en el parche, así que no hace falta preguntarlo.
    expect(entities.ensureSystemType).not.toHaveBeenCalled();
  });

  it('trata la clave duplicada como ficha ya creada y sigue con la edición', async () => {
    const record = entityRecord({ isNew: true, patch: { typeKey: 'CHARACTER', name: 'Roiz' } });
    const store = storeFor(record, queueItem('local-sheet'));
    const server = { id: 'entity-id', name:'Roiz', typeKey:'CHARACTER', data: {}, updatedAt: new Date('2026-08-26T11:00:00.000Z') };
    const entities = {
      create: vi.fn().mockRejectedValue({ code: '23505', message: 'duplicate key value' }),
      ensureSystemType: vi.fn().mockResolvedValue({ id: 'type-character' }),
      get: vi.fn().mockResolvedValue(server),
      update: vi.fn().mockResolvedValue(server),
    };

    const result = await serviceWith(store, entities).syncProject('project-id');

    // El intento anterior sí llegó y se cortó al confirmarlo. Volver a fallar
    // dejaría la ficha atascada para siempre en una cola que no avanza.
    expect(result).toEqual({ synced: 1, conflicts: 0, deferred: 0 });
    expect(entities.update).not.toHaveBeenCalled(); // The identical create was already committed; ACK only.
  });

  it('sube solo lo que el escritor tocó y conserva el resto de la ficha', async () => {
    const record = entityRecord({
      isNew: false,
      patch: { summary: 'Capitana de la guardia', data: { edad: 41 } },
    });
    const store = storeFor(record, queueItem('local-sheet'));
    const entities = {
      create: vi.fn(),
      ensureSystemType: vi.fn(),
      get: vi.fn().mockResolvedValue({
        id: 'entity-id',
        // Esto lo escribió otro dispositivo mientras este estaba sin red.
        data: { edad: 40, ciudad: 'Vera' },
        updatedAt: new Date('2026-08-26T11:00:00.000Z'),
      }),
      update: vi.fn().mockResolvedValue({ id: 'entity-id', updatedAt: new Date('2026-08-26T12:00:00.000Z') }),
    };

    await serviceWith(store, entities).syncProject('project-id');

    expect(entities.update).toHaveBeenCalledWith('project-id', 'entity-id', {
      summary: 'Capitana de la guardia',
      // La ciudad sobrevive: el parche solo pisa la edad, que es lo único que
      // este escritor cambió.
      data: { edad: 41, ciudad: 'Vera' },
    }, '2026-08-26T11:00:00.000Z');
  });

  it('no toca el nombre si el escritor no lo cambió', async () => {
    const record = entityRecord({ isNew: false, patch: { summary: 'Otra cosa' } }, { title: 'Nombre viejo' });
    const store = storeFor(record, queueItem('local-sheet'));
    const entities = {
      get: vi.fn().mockResolvedValue({ id: 'entity-id', data: {}, updatedAt: new Date('2026-08-26T11:00:00.000Z') }),
      update: vi.fn().mockResolvedValue({ id: 'entity-id', updatedAt: new Date() }),
    };

    await serviceWith(store, entities).syncProject('project-id');

    // El título del registro es una etiqueta para la pantalla de borradores,
    // no una intención de renombrar. Mandarlo renombraría la ficha con un
    // nombre viejo cada vez que se corrige cualquier otro campo.
    expect(entities.update).toHaveBeenCalledWith('project-id', 'entity-id', { summary: 'Otra cosa' }, '2026-08-26T11:00:00.000Z');
  });

  it('detecta el conflicto cuando la ficha cambió en el servidor', async () => {
    const record = entityRecord(
      { isNew: false, patch: { summary: 'Mi versión' } },
      { serverUpdatedAt: '2026-08-26T10:00:00.000Z' },
    );
    const store = storeFor(record, queueItem('local-sheet'));
    const entities = {
      get: vi.fn().mockResolvedValue({ id: 'entity-id', data: {}, updatedAt: new Date('2026-08-26T18:00:00.000Z') }),
      update: vi.fn(),
    };

    const result = await serviceWith(store, entities).syncProject('project-id');

    expect(result).toEqual({ synced: 0, conflicts: 1, deferred: 0 });
    expect(entities.update).not.toHaveBeenCalled();
    expect(store.markConflict).toHaveBeenCalledOnce();
  });

  it('no confirma un borrado ambiguo que también podría ser denegado por RLS', async () => {
    const record = entityRecord({ deleted: true });
    const store = storeFor(record, queueItem('local-sheet', 'DELETE'));
    const entities = { get:vi.fn().mockRejectedValue({code:'PGRST116'}), moveToTrash: vi.fn() };

    const result = await serviceWith(store, entities).syncProject('project-id');

    // Si no, la lápida se reintentaría eternamente contra algo que ya no está
    // y bloquearía la cola detrás de ella.
    expect(result).toEqual({ synced: 0, conflicts: 1, deferred: 0 });
  });

  it('sigue subiendo las notas antiguas, que no llevan parche', async () => {
    const record = entityRecord(
      { content: 'Una idea suelta', entityType: 'location' },
      { remoteId: null, title: 'La torre' },
    );
    const store = storeFor(record, queueItem('local-sheet'));
    const entities = {
      ensureSystemType: vi.fn().mockResolvedValue({ id: 'type-location' }),
      create: vi.fn().mockResolvedValue({ id: 'nueva', updatedAt: new Date() }),
    };

    const result = await serviceWith(store, entities).syncProject('project-id');

    // En los dispositivos de la gente hay borradores de antes de esto. Romper
    // su subida sería perder trabajo que ya estaba guardado.
    expect(result.synced).toBe(1);
    expect(entities.ensureSystemType).toHaveBeenCalledWith('project-id', 'LOCATION');
  });
});
