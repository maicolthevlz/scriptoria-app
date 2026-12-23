import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { OfflineAwareDocumentRepository } from './offline-aware-document.repository';
import { SupabaseDocumentRepository } from './supabase-document.repository';
import { OfflineLibraryService } from '../../domains/offline/offline-library.service';
import { OfflineStoreService } from '../../domains/offline/offline-store.service';
import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { SaveDocumentInput } from '../../domains/documents/document.models';
import { OfflineRecord } from '../../domains/offline/offline.models';
import { SessionService } from '../../core/services';

const input: SaveDocumentInput = {
  projectId: 'p', documentId: 'd', expectedVersion: 3, title: 'Local', summary: 'Resumen',
  plainText: 'Mi texto', contentJson: { type: 'doc', content: [{ type: 'paragraph' }] },
  metadata: { specialized: { scene: 's' } }, status: 'DRAFT', writingStatus: 'DRAFT',
};
const record: OfflineRecord = {
  localId: 'local', userId: 'u', projectId: 'p', remoteId: 'd', kind: 'CHAPTER',
  title: 'Local', baseVersion: 3, serverUpdatedAt: null, syncState: 'PENDING',
  payload: { content: input.plainText }, lastError: null, updatedAt: new Date().toISOString(),
};

function setup(pending: OfflineRecord | null, error = { code: 'PT409', message: 'Document version conflict' }) {
  const remote = { save: vi.fn().mockRejectedValue(error) };
  const drafts = { pendingForDocument: vi.fn().mockResolvedValue(pending), copyForDocument: vi.fn().mockResolvedValue(pending),
    captureDocumentSave: vi.fn().mockResolvedValue(record), markConflict: vi.fn().mockResolvedValue(undefined) };
  const library = { readDocument: vi.fn().mockResolvedValue({ documentType: 'CHAPTER', parentId: null, position: 0 }) };
  const sync = { kick: vi.fn() };
  const injector = Injector.create({ providers: [
    { provide: SessionService, useValue: { user: () => ({ id: 'u' }) } },
    { provide: SupabaseDocumentRepository, useValue: remote },
    { provide: OfflineStoreService, useValue: drafts },
    { provide: OfflineLibraryService, useValue: library },
    { provide: SyncEngineService, useValue: sync },
  ] });
  return { repository: runInInjectionContext(injector, () => new OfflineAwareDocumentRepository()), remote, drafts, sync, error };
}

describe('online writing conflicts retain the real local draft', () => {
  it('waits for a durable local commit before sending any bytes to Supabase',async()=>{
    const s=setup(null);let committed!:(value:OfflineRecord)=>void;
    s.drafts.captureDocumentSave.mockReturnValue(new Promise(resolve=>committed=resolve));
    const operation=s.repository.save(input);const result=expect(operation).rejects.toBe(s.error);
    await vi.waitFor(()=>expect(s.drafts.captureDocumentSave).toHaveBeenCalledOnce());
    expect(s.remote.save).not.toHaveBeenCalled();committed(record);await result;expect(s.remote.save).toHaveBeenCalledOnce();
  });
  it('never attempts remote save when the local transaction fails',async()=>{
    const s=setup(null);s.drafts.captureDocumentSave.mockRejectedValue(new Error('QuotaExceededError'));
    await expect(s.repository.save(input)).rejects.toThrow('QuotaExceededError');expect(s.remote.save).not.toHaveBeenCalled();
  });
  it.each(['PT409', '40001'])('captures rich content and metadata but does not queue a retry (%s)', async code => {
    const s = setup(null, { code, message: 'Document version conflict' });
    await expect(s.repository.save(input)).rejects.toBe(s.error);
    expect(s.drafts.captureDocumentSave).toHaveBeenCalledWith(expect.objectContaining({ save: input, baseVersion: 3 }));
    expect(s.drafts.markConflict).toHaveBeenCalledWith(record, expect.any(String));
    expect(s.remote.save).toHaveBeenCalledOnce();
    expect(s.sync.kick).not.toHaveBeenCalled();
  });
  it('updates an unresolved local conflict without another HTTP save', async () => {
    const s = setup({ ...record, syncState: 'CONFLICT', baseVersion: 2 });
    await expect(s.repository.save(input)).rejects.toMatchObject({ code: 'PT409' });
    expect(s.remote.save).not.toHaveBeenCalled();
    expect(s.drafts.captureDocumentSave).toHaveBeenCalledWith(expect.objectContaining({ save: input, baseVersion: 2 }));
    expect(s.drafts.markConflict).toHaveBeenCalledOnce();
    expect(s.sync.kick).not.toHaveBeenCalled();
  });
  it('retains a local checkpoint on revocation without retrying unauthorized writes', async () => {
    const s = setup(null, { code: '42501', message: 'Document not accessible' });
    await expect(s.repository.save(input)).rejects.toBe(s.error);
    expect(s.drafts.captureDocumentSave).toHaveBeenCalledOnce();
    expect(s.drafts.markConflict).toHaveBeenCalledWith(record,expect.stringContaining('Acceso revocado'));
    expect(s.sync.kick).not.toHaveBeenCalled();
  });
});
