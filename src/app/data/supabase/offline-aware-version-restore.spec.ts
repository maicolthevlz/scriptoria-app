import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { OfflineAwareDocumentRepository } from './offline-aware-document.repository';
import { SupabaseDocumentRepository } from './supabase-document.repository';
import { OfflineLibraryService } from '../../domains/offline/offline-library.service';
import { OfflineStoreService } from '../../domains/offline/offline-store.service';
import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { SaveDocumentInput } from '../../domains/documents/document.models';
import { SessionService } from '../../core/services';

describe('offline-aware historical restore', () => {
  it('fails closed through the remote version-checked save without queueing the old snapshot', async () => {
    const save = vi.fn().mockRejectedValue(new Error('network lost'));
    const captureDocumentSave = vi.fn();
    const injector = Injector.create({ providers: [
      { provide: SessionService, useValue: { user: () => ({ id: 'u' }) } },
      { provide: SupabaseDocumentRepository, useValue: { restoreVersionSnapshot: save } },
      { provide: OfflineLibraryService, useValue: {} },
      { provide: OfflineStoreService, useValue: { captureDocumentSave } },
      { provide: SyncEngineService, useValue: {} },
    ] });

    const repository = runInInjectionContext(injector, () => new OfflineAwareDocumentRepository());
    const input = { projectId: 'p', documentId: 'd', expectedVersion: 9 } as SaveDocumentInput;

    await expect(repository.restoreVersionSnapshot(input)).rejects.toThrow('network lost');
    expect(save).toHaveBeenCalledWith(input);
    expect(captureDocumentSave).not.toHaveBeenCalled();
  });

  it('does not substitute an offline cached document when the confirmed read fails', async () => {
    const readDocument = vi.fn().mockResolvedValue({ id: 'd', version: 4 });
    const get = vi.fn().mockRejectedValue(new Error('network unavailable'));
    const injector = Injector.create({ providers: [
      { provide: SessionService, useValue: { user: () => ({ id: 'u' }) } },
      { provide: SupabaseDocumentRepository, useValue: { get } },
      { provide: OfflineLibraryService, useValue: { readDocument } },
      { provide: OfflineStoreService, useValue: {} },
      { provide: SyncEngineService, useValue: {} },
    ] });
    const repository = runInInjectionContext(injector, () => new OfflineAwareDocumentRepository());

    await expect(repository.getPersistedDocument('p', 'd')).rejects.toThrow('network unavailable');
    expect(get).toHaveBeenCalledWith('p', 'd');
    expect(readDocument).not.toHaveBeenCalled();
  });

  it('does not queue an optimistic-version conflict for later overwrite', async () => {
    const save = vi.fn().mockRejectedValue(new Error('Document version conflict'));
    const captureDocumentSave = vi.fn();
    const injector = Injector.create({ providers: [
      { provide: SessionService, useValue: { user: () => ({ id: 'u' }) } },
      { provide: SupabaseDocumentRepository, useValue: { restoreVersionSnapshot: save } },
      { provide: OfflineLibraryService, useValue: {} },
      { provide: OfflineStoreService, useValue: { captureDocumentSave } },
      { provide: SyncEngineService, useValue: {} },
    ] });
    const repository = runInInjectionContext(injector, () => new OfflineAwareDocumentRepository());
    const input = { projectId: 'p', documentId: 'd', expectedVersion: 9 } as SaveDocumentInput;

    await expect(repository.restoreVersionSnapshot(input)).rejects.toThrow('Document version conflict');
    expect(captureDocumentSave).not.toHaveBeenCalled();
  });
});
