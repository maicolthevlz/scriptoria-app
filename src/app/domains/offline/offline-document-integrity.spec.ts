import { describe, expect, it, vi } from 'vitest';

import { OfflineRecord } from './offline.models';
import { OfflineStoreService } from './offline-store.service';
import { applyPending } from './pending-document';

describe('offline document persistence contract', () => {
  it('reopens and syncs a newly created specialized document without losing structure or metadata', async () => {
    const records = new Map<string, OfflineRecord>();
    const persistence = {
      getRecord: vi.fn(async (localId: string) => structuredClone(records.get(localId) ?? null)),
      listRecords: vi.fn().mockImplementation(async (projectId: string) =>
        [...records.values()].filter(record => record.projectId === projectId)),
      putRecord: vi.fn().mockImplementation(async (record: OfflineRecord) => {
        records.set(record.localId, structuredClone(record));
      }),
      putQueue: vi.fn().mockResolvedValue(undefined),
    };
    const store = Object.create(OfflineStoreService.prototype) as OfflineStoreService;
    Object.assign(store as object, {
      persistence,
      session: { user: () => ({ id: 'writer-1' }) },
    });

    const created = await store.captureDocumentCreate({
      documentId: 'page-client-id',
      projectId: 'project-1',
      documentType: 'PAGE',
      title: 'Página 8',
      summary: 'Apertura',
      parentId: 'volume-1',
      position: 8,
      metadata: { manga: { layout: 'splash' } },
    });
    const saved = await store.captureDocumentSave({
      save: {
        projectId: 'project-1',
        documentId: 'page-client-id',
        expectedVersion: 0,
        title: 'Página 8',
        summary: 'Apertura revisada',
        plainText: 'La ciudad despierta.',
        contentJson: { type: 'doc', content: [{ type: 'panel', attrs: { id: 'panel-1' } }] },
        status: 'REVISION',
        writingStatus: 'IN_REVIEW',
        metadata: { manga: { layout: 'splash', panels: ['panel-1'] } },
      },
      documentType: 'PAGE',
      parentId: 'volume-1',
      position: 8,
      baseVersion: null,
    });

    expect(saved.localId).toBe(created.localId);
    const reopened = structuredClone(records.get(saved.localId)!);
    const document = applyPending(reopened, null);

    expect(document).toMatchObject({
      id: 'page-client-id',
      projectId: 'project-1',
      documentType: 'PAGE',
      parentId: 'volume-1',
      position: 8,
      title: 'Página 8',
      summary: 'Apertura revisada',
      plainText: 'La ciudad despierta.',
      status: 'REVISION',
      writingStatus: 'IN_REVIEW',
      metadata: { manga: { layout: 'splash', panels: ['panel-1'] } },
    });
    expect(document.contentJson).toEqual({
      type: 'doc',
      content: [{ type: 'panel', attrs: { id: 'panel-1' } }],
    });
  });
});
