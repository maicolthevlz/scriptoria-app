import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineStoreService } from './offline-store.service';

describe('offline cleanup captures account across asynchronous reads', () => {
  let owner: string | null;
  const persistence = {
    listAllRecords: vi.fn(), listAllMediaUploads: vi.fn(), listStoryCompilerSnapshots: vi.fn(),
    removeRecord: vi.fn(), removeMediaUpload: vi.fn(), removeStoryCompilerSnapshot: vi.fn(),
  };
  const store = () => Object.assign(Object.create(OfflineStoreService.prototype), {
    session: { user: () => owner ? { id: owner } : null }, persistence,
  }) as OfflineStoreService;
  beforeEach(() => {
    vi.clearAllMocks(); owner = 'a';
    persistence.listAllRecords.mockResolvedValue([{ userId: 'a', localId: 'a-draft' }, { userId: 'b', localId: 'b-draft' }]);
    persistence.listAllMediaUploads.mockResolvedValue([{ userId: 'a', id: 'a-upload' }, { userId: 'b', id: 'b-upload' }]);
    persistence.listStoryCompilerSnapshots.mockResolvedValue([{ userId: 'a', id: 'a-build' }, { userId: 'b', id: 'b-build' }]);
  });
  it('removes only the captured owner records, uploads and compiler checkpoints', async () => {
    await store().clearAll();
    expect(persistence.removeRecord.mock.calls).toEqual([['a-draft']]);
    expect(persistence.removeMediaUpload.mock.calls).toEqual([['a-upload']]);
    expect(persistence.removeStoryCompilerSnapshot.mock.calls).toEqual([['a-build']]);
  });
  it('aborts all removals when user changes while persistence is being read', async () => {
    persistence.listAllRecords.mockImplementationOnce(async () => { owner = 'b'; return []; });
    await expect(store().clearAll()).rejects.toThrow('cuenta');
    expect(persistence.removeRecord).not.toHaveBeenCalled();
    expect(persistence.removeMediaUpload).not.toHaveBeenCalled();
    expect(persistence.removeStoryCompilerSnapshot).not.toHaveBeenCalled();
  });
  it('performs no reads or removals without a session', async () => {
    owner = null;
    await store().clearAll();
    expect(persistence.listAllRecords).not.toHaveBeenCalled();
  });
});
