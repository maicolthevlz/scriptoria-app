import { describe, expect, it, vi } from 'vitest';
import { DocumentRepository } from '../../data/repositories/document.repository';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { OfflineMediaUpload, OfflineQueueItem, OfflineRecord } from './offline.models';
import { OfflineStoreService } from './offline-store.service';
import { OfflineSyncService } from './offline-sync.service';
import { Network } from '@capacitor/network';

vi.mock('@capacitor/network', () => ({ Network: {
  getStatus: vi.fn(async () => ({ connected: true, connectionType: 'wifi' })),
  addListener: vi.fn(async () => ({ remove: async () => undefined })),
} }));

function pendingChapter(): OfflineRecord {
  return {
    localId: 'local-document',
    userId: 'writer',
    projectId: 'project-id',
    remoteId: null,
    kind: 'CHAPTER',
    title: 'Capítulo uno',
    payload: { content: 'Texto local' },
    baseVersion: null,
    serverUpdatedAt: null,
    syncState: 'PENDING',
    lastError: null,
    updatedAt: '2026-07-25T10:00:00.000Z',
  };
}

const queueItem: OfflineQueueItem = {
  id: 'local-document',
  localId: 'local-document',
  userId: 'writer',
  projectId: 'project-id',
  operation: 'UPSERT',
  force: false,
  createdAt: '2026-07-25T10:00:00.000Z',
};

describe('OfflineSyncService recovery', () => {
  it('shares the initial network check between concurrent startup callers', async () => {
    let release!:(value:{connected:boolean;connectionType:'none'})=>void;
    vi.mocked(Network.getStatus).mockImplementationOnce(() => new Promise(resolve => { release=resolve; }));
    const service = new OfflineSyncService({} as OfflineStoreService,{} as DocumentRepository,{} as EntityRepository);
    const first=service.initialize(),second=service.initialize();
    expect(second).toBe(first);
    let initialized=false;void second.then(()=>{initialized=true;});
    await Promise.resolve();expect(initialized).toBe(false);
    release({connected:false,connectionType:'none'});await Promise.all([first,second]);
    expect(service.online()).toBe(false);service.ngOnDestroy();
  });
  it.each([null,3])('does not ACK an unknown revision or denied offline delete (%s)',async baseVersion=>{
    const record={...pendingChapter(),remoteId:'remote-document',baseVersion,payload:{content:'LOCAL 🌌 e\u0301\r\n終  ',deleted:true}};
    const store={queue:vi.fn().mockResolvedValue([{...queueItem,operation:'DELETE'}]),mediaUploads:vi.fn().mockResolvedValue([]),get:vi.fn().mockResolvedValue(record),markSynced:vi.fn(),markConflict:vi.fn(),returnToLocal:vi.fn()};
    const documents={moveToTrash:vi.fn().mockRejectedValue({code:'42501',message:'No se pudo mover el documento'})};
    const service=new OfflineSyncService(store as unknown as OfflineStoreService,documents as unknown as DocumentRepository,{} as EntityRepository);
    vi.spyOn(service,'initialize').mockResolvedValue();
    await expect(service.syncProject('project-id')).resolves.toEqual({synced:0,conflicts:1,deferred:0});
    expect(store.markSynced).not.toHaveBeenCalled();expect(store.markConflict).toHaveBeenCalledWith(record,expect.any(String));
    if(baseVersion===null)expect(documents.moveToTrash).not.toHaveBeenCalled();else expect(documents.moveToTrash).toHaveBeenCalledWith('project-id','remote-document',3);
  });
  it.each(['PT409', '40001'])('preserves a raced RPC conflict (%s) without requeueing or overwriting', async code => {
    let record = { ...pendingChapter(), remoteId: 'remote-document', baseVersion: 3 };
    const latest = { ...record, payload: { content: 'Texto editado durante la petición', metadata: { keep: true } } };
    const store = {
      queue: vi.fn().mockImplementation(async () => record.syncState === 'CONFLICT' ? [] : [queueItem]),
      mediaUploads: vi.fn().mockResolvedValue([]), get: vi.fn().mockImplementation(async () => record),
      markSynced: vi.fn(), returnToLocal: vi.fn(),
      markConflict: vi.fn().mockImplementation(async next => { record = { ...next, syncState: 'CONFLICT' }; }),
    };
    const documents = {
      get: vi.fn().mockResolvedValue({ id: 'remote-document', version: 3, documentType: 'CHAPTER',
        updatedAt: new Date(), status: 'DRAFT', writingStatus: 'DRAFT', metadata: {},
        contentJson: {}, plainText: 'Servidor', parentId: null, title: 'Remoto', summary: null }),
      save: vi.fn().mockImplementation(async () => {
        record = latest;
        throw { code, message: 'Document version conflict', details: null, hint: null };
      }),
    };
    const service = new OfflineSyncService(store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository, {} as EntityRepository);
    vi.spyOn(service, 'initialize').mockResolvedValue();
    await expect(service.syncProject('project-id')).resolves.toEqual({ synced: 0, conflicts: 1, deferred: 0 });
    expect(record.payload).toEqual(latest.payload);
    expect(record.syncState).toBe('CONFLICT');
    expect(store.markConflict).toHaveBeenCalledOnce();
    expect(store.returnToLocal).not.toHaveBeenCalled();
    expect(store.markSynced).not.toHaveBeenCalled();
    await expect(service.syncProject('project-id')).resolves.toEqual({ synced: 0, conflicts: 0, deferred: 0 });
    expect(documents.save).toHaveBeenCalledOnce();
  });
  it('debounces reconnects and cancels them on offline/destruction', async () => {
    vi.useFakeTimers();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    const service = new OfflineSyncService({} as OfflineStoreService,
      {} as DocumentRepository, {} as EntityRepository);
    const sync = vi.spyOn(service, 'syncEverything').mockResolvedValue({ synced: 0, conflicts: 0, deferred: 0 });
    const network = service as unknown as { onNetworkChange(online: boolean): void };
    try {
      network.onNetworkChange(false);
      network.onNetworkChange(true);
      network.onNetworkChange(true);
      expect(sync).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(500);
      expect(sync).toHaveBeenCalledOnce();
      network.onNetworkChange(false);
      network.onNetworkChange(true);
      network.onNetworkChange(false);
      await vi.advanceTimersByTimeAsync(5000);
      expect(sync).toHaveBeenCalledOnce();
      network.onNetworkChange(true);
      service.ngOnDestroy();
      await vi.advanceTimersByTimeAsync(5000);
      expect(sync).toHaveBeenCalledOnce();
    } finally { random.mockRestore(); vi.useRealTimers(); }
  });

  it('acquires the sync lock before initialization and queue reads yield', async () => {
    const store = {
      queue: vi.fn().mockResolvedValue([]),
      mediaUploads: vi.fn().mockResolvedValue([]),
    };
    const service = new OfflineSyncService(store as unknown as OfflineStoreService,
      {} as DocumentRepository, {} as EntityRepository);
    let release!: () => void;
    vi.spyOn(service, 'initialize').mockImplementation(() => new Promise<void>(resolve => { release = resolve; }));
    const first = service.syncProject('one');
    const second = service.syncProject('one');
    // Only the first invocation may enter initialization or touch the queue.
    expect(service.initialize).toHaveBeenCalledOnce();
    release();
    await Promise.all([first, second]);
    expect(store.queue).toHaveBeenCalledOnce();
    expect(service.syncing()).toBe(false);
  });

  it('releases the sync lock when reading the queue fails', async () => {
    const store = { queue: vi.fn().mockRejectedValueOnce(new Error('disk unavailable')).mockResolvedValue([]),
      mediaUploads: vi.fn().mockResolvedValue([]) };
    const service = new OfflineSyncService(store as unknown as OfflineStoreService,
      {} as DocumentRepository, {} as EntityRepository);
    vi.spyOn(service, 'initialize').mockResolvedValue();
    await expect(service.syncProject('one')).rejects.toThrow('disk unavailable');
    expect(service.syncing()).toBe(false);
    await expect(service.syncProject('one')).resolves.toEqual({ synced: 0, conflicts: 0, deferred: 0 });
  });

  it('stops requesting records once the connection fails, keeping the remaining queue pending', async () => {
    const record = pendingChapter();
    const store = {
      queue: vi.fn().mockResolvedValue([queueItem, { ...queueItem, localId: 'second' }]),
      mediaUploads: vi.fn().mockResolvedValue([]), get: vi.fn().mockResolvedValue(record),
      returnToLocal: vi.fn(), markConflict: vi.fn(), markSynced: vi.fn(),
    };
    const documents = { create: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) };
    const service = new OfflineSyncService(store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository, {} as EntityRepository);
    vi.spyOn(service, 'initialize').mockResolvedValue();
    expect(await service.syncProject('one')).toEqual({ synced: 0, conflicts: 0, deferred: 2 });
    expect(documents.create).toHaveBeenCalledOnce();
    expect(store.get.mock.calls.every(([id]) => id !== 'second')).toBe(true);
    expect(store.markSynced).not.toHaveBeenCalled();
  });

  it('reuses the remote document after the first save fails', async () => {
    let record = pendingChapter();
    const store = {
      queue: vi.fn().mockResolvedValue([queueItem]),
      mediaUploads: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockImplementation(async () => record),
      enqueue: vi.fn().mockImplementation(async (next: OfflineRecord) => {
        record = { ...next, syncState: 'PENDING' };
        return record;
      }),
      markSynced: vi.fn().mockImplementation(async (next: OfflineRecord) => {
        record = { ...next, syncState: 'SYNCED' };
      }),
      markConflict: vi.fn(),
      returnToLocal: vi.fn().mockImplementation(async (next: OfflineRecord) => {
        record = { ...next, syncState: 'LOCAL' };
      }),
      remove: vi.fn(),
    };
    const remoteDocument = {
      id: 'remote-document',
      version: 1,
      updatedAt: new Date('2026-07-25T10:01:00.000Z'),
      summary: null,
      metadata: { createdOffline: true },
      status: 'DRAFT',
    };
    const documents = {
      create: vi.fn().mockResolvedValue(remoteDocument),
      get: vi.fn().mockResolvedValue(remoteDocument),
      save: vi.fn()
        .mockRejectedValueOnce(new Error('network interrupted after create'))
        .mockResolvedValueOnce({ ...remoteDocument, version: 2 }),
    };
    const service = new OfflineSyncService(
      store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository,
      {} as EntityRepository,
    );
    vi.spyOn(service, 'initialize').mockResolvedValue();

    const first = await service.syncProject('project-id');
    expect(first).toEqual({ synced: 0, conflicts: 0, deferred: 1 });
    expect(record.remoteId).toBe('remote-document');
    expect(store.enqueue).toHaveBeenCalledOnce();

    service.online.set(true);
    const second = await service.syncProject('project-id');
    expect(second).toEqual({ synced: 1, conflicts: 0, deferred: 0 });
    expect(documents.create).toHaveBeenCalledOnce();
    expect(documents.get).toHaveBeenCalledOnce();
    expect(store.markSynced).toHaveBeenCalledOnce();
  });

  it('crea —no actualiza— un capítulo que nació sin red y se editó sin red', async () => {
    // El escritor creó el capítulo en un avión y siguió escribiendo dentro. El
    // registro lleva su id de cliente y contenido, pero el servidor no lo ha
    // visto nunca: eso lo dice `baseVersion` en nulo, y confundirlo con una
    // edición dejaba el capítulo intentando actualizar algo que no existe,
    // reintento tras reintento, para siempre.
    let record: OfflineRecord = {
      ...pendingChapter(),
      remoteId: 'id-del-cliente',
      payload: { content: 'Escrito en el avión', contentJson: { type: 'doc', content: [] } },
      baseVersion: null,
    };
    const store = {
      queue: vi.fn().mockResolvedValue([queueItem]),
      mediaUploads: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockImplementation(async () => record),
      enqueue: vi.fn().mockImplementation(async (next: OfflineRecord) => {
        record = { ...next, syncState: 'PENDING' };
        return record;
      }),
      markSynced: vi.fn().mockResolvedValue(undefined),
      markConflict: vi.fn(),
      returnToLocal: vi.fn(),
      remove: vi.fn(),
    };
    const creado = {
      id: 'id-del-cliente',
      version: 1,
      updatedAt: new Date('2026-08-26T10:01:00.000Z'),
      metadata: {},
    };
    const documents = {
      create: vi.fn().mockResolvedValue(creado),
      get: vi.fn(),
      save: vi.fn().mockResolvedValue({ ...creado, version: 2 }),
    };
    const service = new OfflineSyncService(
      store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository,
      {} as EntityRepository,
    );
    vi.spyOn(service, 'initialize').mockResolvedValue();
    service.online.set(true);

    const result = await service.syncProject('project-id');

    expect(result).toEqual({ synced: 1, conflicts: 0, deferred: 0 });
    // Con su id de siempre: los enlaces escritos sin red siguen apuntando ahí.
    expect(documents.create).toHaveBeenCalledWith(expect.objectContaining({ id: 'id-del-cliente' }));
    expect(documents.get).not.toHaveBeenCalled();
    expect(documents.save).toHaveBeenCalledWith(expect.objectContaining({ plainText: 'Escrito en el avión' }));
  });

  it('creates a specialized document with its full offline state', async () => {
    let record: OfflineRecord = {
      ...pendingChapter(),
      remoteId: 'page-client-id',
      payload: {
        documentType: 'PAGE',
        parentId: 'volume-1',
        position: 8,
        content: 'Página completa',
        contentJson: { type: 'doc', content: [{ type: 'panel', attrs: { id: 'p1' } }] },
        summary: 'Splash page',
        status: 'REVISION',
        writingStatus: 'IN_REVIEW',
        metadata: { manga: { layout: 'splash', secret: 'narrative-data' } },
      },
      baseVersion: null,
    };
    const store = {
      queue: vi.fn().mockResolvedValue([queueItem]),
      mediaUploads: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockImplementation(async () => record),
      enqueue: vi.fn().mockImplementation(async (next: OfflineRecord) => {
        record = { ...next, syncState: 'PENDING' };
        return record;
      }),
      markSynced: vi.fn().mockResolvedValue(undefined),
      markConflict: vi.fn(),
      returnToLocal: vi.fn(),
      remove: vi.fn(),
    };
    const created = {
      id: 'page-client-id', version: 1, updatedAt: new Date(), metadata: {},
    };
    const documents = {
      create: vi.fn().mockResolvedValue(created),
      get: vi.fn(),
      save: vi.fn().mockResolvedValue({ ...created, version: 2 }),
    };
    const service = new OfflineSyncService(
      store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository,
      {} as EntityRepository,
    );
    vi.spyOn(service, 'initialize').mockResolvedValue();
    service.online.set(true);

    await expect(service.syncProject('project-id')).resolves.toEqual({ synced: 1, conflicts: 0, deferred: 0 });
    expect(documents.create).toHaveBeenCalledWith(expect.objectContaining({
      id: 'page-client-id', parentId: 'volume-1', documentType: 'PAGE', summary: 'Splash page',
    }));
    expect(documents.save).toHaveBeenCalledWith(expect.objectContaining({
      plainText: 'Página completa',
      status: 'REVISION',
      writingStatus: 'IN_REVIEW',
      metadata: { manga: { layout: 'splash', secret: 'narrative-data' } },
    }));
  });

  it('marks a real version conflict and never overwrites the remote document', async () => {
    const record = { ...pendingChapter(), remoteId: 'remote-document', baseVersion: 3 };
    const store = {
      queue: vi.fn().mockResolvedValue([queueItem]),
      mediaUploads: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(record),
      markSynced: vi.fn(),
      markConflict: vi.fn().mockResolvedValue(undefined),
      returnToLocal: vi.fn(),
      remove: vi.fn(),
    };
    const documents = {
      get: vi.fn().mockResolvedValue({
        id: 'remote-document', version: 4, updatedAt: new Date(), status: 'DRAFT',
        writingStatus: 'DRAFT', metadata: {}, contentJson: {}, plainText: 'Servidor',
        documentType: 'CHAPTER', parentId: null, position: 0, title: 'Remoto', summary: null,
      }),
      save: vi.fn(),
    };
    const service = new OfflineSyncService(
      store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository,
      {} as EntityRepository,
    );
    vi.spyOn(service, 'initialize').mockResolvedValue();
    service.online.set(true);

    await expect(service.syncProject('project-id')).resolves.toEqual({ synced: 0, conflicts: 1, deferred: 0 });
    expect(store.markConflict).toHaveBeenCalledOnce();
    expect(documents.save).not.toHaveBeenCalled();
  });

  it('keeps local metadata intact when the writer resolves a conflict with their version', async () => {
    const localMetadata = { memoir: { lifeStage: '2015', people: ['Lucía'] } };
    const record = {
      ...pendingChapter(),
      remoteId: 'remote-document',
      baseVersion: 3,
      payload: {
        content: 'Mi versión',
        resolutionBase: 4,
        contentJson: { type: 'doc', content: [{ type: 'paragraph' }] },
        summary: 'Resumen local',
        status: 'REVISION',
        writingStatus: 'IN_REVIEW',
        metadata: localMetadata,
      },
    };
    const forcedQueue = { ...queueItem, force: true };
    const store = {
      queue: vi.fn().mockResolvedValue([forcedQueue]),
      mediaUploads: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(record),
      markSynced: vi.fn().mockResolvedValue(undefined),
      markConflict: vi.fn(),
      returnToLocal: vi.fn(),
      remove: vi.fn(),
    };
    const remote = {
      id: 'remote-document', version: 4, updatedAt: new Date(), status: 'DRAFT',
      writingStatus: 'DRAFT', metadata: { remoteOnly: true }, contentJson: {}, plainText: 'Servidor',
      documentType: 'CHAPTER', parentId: null, position: 0, title: 'Remoto', summary: null,
    };
    const documents = {
      get: vi.fn().mockResolvedValue(remote),
      save: vi.fn().mockResolvedValue({ ...remote, version: 5 }),
    };
    const service = new OfflineSyncService(
      store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository,
      {} as EntityRepository,
    );
    vi.spyOn(service, 'initialize').mockResolvedValue();
    service.online.set(true);

    await expect(service.syncProject('project-id')).resolves.toEqual({ synced: 1, conflicts: 0, deferred: 0 });
    expect(documents.save).toHaveBeenCalledWith(expect.objectContaining({
      expectedVersion: 4,
      plainText: 'Mi versión',
      summary: 'Resumen local',
      metadata: localMetadata,
    }));
  });

  it('removes an orphan queue entry without invoking remote repositories', async () => {
    const store = {
      queue: vi.fn().mockResolvedValue([queueItem]),
      mediaUploads: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(null),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const documents = { create: vi.fn(), get: vi.fn(), save: vi.fn() };
    const entities = { create: vi.fn(), get: vi.fn(), update: vi.fn() };
    const service = new OfflineSyncService(
      store as unknown as OfflineStoreService,
      documents as unknown as DocumentRepository,
      entities as unknown as EntityRepository,
    );
    vi.spyOn(service, 'initialize').mockResolvedValue();

    await expect(service.syncProject('project-id')).resolves.toEqual({
      synced: 0,
      conflicts: 0,
      deferred: 0,
    });
    expect(store.remove).toHaveBeenCalledWith('local-document');
    expect(documents.create).not.toHaveBeenCalled();
    expect(entities.create).not.toHaveBeenCalled();
  });

  it('replays an optimized image with its stable id and dependent idea link', async () => {
    const upload: OfflineMediaUpload = {
      id: '11111111-1111-4111-8111-111111111111',
      userId: 'writer',
      projectId: 'project-id',
      input: {
        mediaId: '11111111-1111-4111-8111-111111111111',
        projectId: 'project-id',
        contextId: '22222222-2222-4222-8222-222222222222',
        category: 'REFERENCE',
        metadata: { quickIdeaId: '22222222-2222-4222-8222-222222222222' },
        prepared: {
          originalFileName: 'idea.png',
          originalMimeType: 'image/png',
          originalSizeBytes: 20,
          width: 1,
          height: 1,
          originalWidth: 1,
          originalHeight: 1,
          compressed: true,
        },
      },
      file: new Blob(['webp'], { type: 'image/webp' }),
      fileName: 'idea.webp',
      fileType: 'image/webp',
      fileLastModified: 1,
      createdAt: '2026-08-28T10:00:00.000Z',
      lastError: null,
    };
    const store = {
      queue: vi.fn().mockResolvedValue([]),
      mediaUploads: vi.fn().mockResolvedValue([upload]),
      removeMediaUpload: vi.fn().mockResolvedValue(undefined),
    };
    const ideas = { attachMedia: vi.fn().mockResolvedValue(undefined) };
    const media = { upload: vi.fn().mockResolvedValue({ id: upload.id }) };
    const service = new OfflineSyncService(
      store as unknown as OfflineStoreService,
      {} as DocumentRepository as never,
      {} as EntityRepository as never,
      ideas as never,
      media as never,
    );
    vi.spyOn(service, 'initialize').mockResolvedValue();
    service.online.set(true);

    await expect(service.syncProject('project-id')).resolves.toEqual({
      synced: 1,
      conflicts: 0,
      deferred: 0,
    });
    expect(media.upload).toHaveBeenCalledWith(expect.objectContaining({
      mediaId: upload.id,
      projectId: 'project-id',
    }));
    expect(ideas.attachMedia).toHaveBeenCalledWith('project-id', '22222222-2222-4222-8222-222222222222', upload.id);
    expect(store.removeMediaUpload).toHaveBeenCalledWith(upload.id);
  });
});
