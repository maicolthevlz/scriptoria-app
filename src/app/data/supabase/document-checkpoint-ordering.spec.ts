import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../core/services';
import { OfflineAwareDocumentRepository } from './offline-aware-document.repository';
import { SupabaseDocumentRepository } from './supabase-document.repository';
import { OfflineLibraryService } from '../../domains/offline/offline-library.service';
import { OfflineStoreService } from '../../domains/offline/offline-store.service';
import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { OfflineQueueItem, OfflineRecord, sameOfflineRevision, concurrentDraftRecovery } from '../../domains/offline/offline.models';
import { SaveDocumentInput } from '../../domains/documents/document.models';
import { withDocumentSaveLock } from '../../core/document-save-lock';
import {criticalAdFlowActive} from '../../domains/monetization/ad-critical-flow';

function deferred<T>() { let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
const input = (text: string): SaveDocumentInput => ({ projectId: 'p', documentId: 'd', expectedVersion: 3,
  title: 'Unique manuscript', summary: '', plainText: text,
  contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
  metadata: { specialized: { marker: text } }, status: 'DRAFT', writingStatus: 'DRAFT' });

function fixture() {
  let userId = 'a'; const session = { user: () => ({ id: userId }) };
  const records = new Map<string, OfflineRecord>(), queue = new Map<string, OfflineQueueItem>();
  const persistence = {
    findDocument: async (owner: string, id: string) => [...records.values()].find(r => r.userId === owner && r.remoteId === id) ?? null,
    getRecord: async (id: string) => records.get(id) ?? null,
    commitRecord: vi.fn(async (record: OfflineRecord, item: OfflineQueueItem | null | undefined, expected?: OfflineRecord) => {
      if (expected && !sameOfflineRevision(records.get(record.localId) ?? null, expected)) return false;
      const recovery = concurrentDraftRecovery(records.get(record.localId) ?? null, record);
      if (recovery) records.set(recovery.localId, structuredClone(recovery));
      records.set(record.localId, structuredClone(record));
      if (item === null) queue.delete(record.localId); else if (item) queue.set(item.id, structuredClone(item));
      return true;
    }),
  };
  const drafts = Object.assign(Object.create(OfflineStoreService.prototype), { persistence, session, localWriterId: 'tab-A' }) as OfflineStoreService;
  const library = { readDocument: vi.fn().mockResolvedValue({ documentType: 'CHAPTER', projectId: 'p', parentId: null, position: 0 }), remember: vi.fn() };
  const remote = { get: vi.fn(), save: vi.fn(async (save: SaveDocumentInput) => ({ id: 'd', version: save.expectedVersion + 1, updatedAt: new Date(), ...save })) };
  const injector = Injector.create({ providers: [
    { provide: SessionService, useValue: session }, { provide: SupabaseDocumentRepository, useValue: remote },
    { provide: OfflineStoreService, useValue: drafts }, { provide: OfflineLibraryService, useValue: library },
    { provide: SyncEngineService, useValue: { kick: vi.fn() } },
  ] });
  return { repository: runInInjectionContext(injector, () => new OfflineAwareDocumentRepository()),
    drafts, records, queue, library, remote, persistence, switchTo: (id: string) => { userId = id; } };
}

describe('P0.2 checkpoint ordering and account binding', () => {
  it('blocks automatic ads while an autosave is in flight, even after leaving Writer',async()=>{
    const f=fixture(),gate=deferred<never>();f.remote.save.mockReturnValueOnce(gate.promise);
    expect(criticalAdFlowActive()).toBe(false);const saving=f.repository.save(input('SAVED LOCALLY FIRST'));
    expect(criticalAdFlowActive()).toBe(true);await vi.waitFor(()=>expect(f.remote.save).toHaveBeenCalledOnce());
    expect(criticalAdFlowActive()).toBe(true);gate.resolve({id:'d',version:4,updatedAt:new Date()} as never);await saving;
    expect(criticalAdFlowActive()).toBe(false);
  });
  it('releases the ad guard after a save failure without deleting the local checkpoint',async()=>{
    const f=fixture();f.remote.save.mockRejectedValueOnce({status:503});
    await expect(f.repository.save(input('RECOVERABLE'))).rejects.toBeInstanceOf(Error);
    expect(criticalAdFlowActive()).toBe(false);expect([...f.records.values()][0].payload['content']).toBe('RECOVERABLE');
  });
  it('P0.3 a delayed tab cannot adopt another tab ACK and silently overwrite its prose', async () => {
    const f = fixture(), lease = deferred<void>();
    const held = withDocumentSaveLock('p:d', () => lease.promise);
    const old = input('TAB A 🔥 e\u0301\r\n終  ');
    const saving = f.repository.save(old).then(() => null, error => error);
    await vi.waitFor(() => expect(f.records.size).toBe(1));
    const a = [...f.records.values()][0];
    const b = { ...a, localRevision: 'tab-B-revision', baseVersion: 4,
      payload: { ...a.payload, localWriterId: 'tab-B', content: 'TAB B' } };
    await f.persistence.commitRecord(b, null);
    f.records.set(a.localId, { ...b, syncState: 'SYNCED' });
    lease.resolve(); await held;
    expect(await saving).toMatchObject({ code: 'PT409' });
    expect(f.remote.save).not.toHaveBeenCalled();
    expect(f.records.get(a.localRevision!)?.payload['content']).toBe(old.plainText);
    expect(f.records.get(a.localId)?.payload['content']).toBe('TAB B');
  });

  it('P0.3 a stale tab saving after another tab ACK requires explicit resolution', async () => {
    const f = fixture();
    await f.repository.captureLocal(input('TAB A BASE'));
    const a = [...f.records.values()][0];
    f.records.set(a.localId, { ...a, localRevision: 'B', baseVersion: 4, syncState: 'SYNCED',
      payload: { ...a.payload, localWriterId: 'tab-B', content: 'ACKNOWLEDGED B' } });
    await expect(f.repository.save(input('STALE A'))).rejects.toMatchObject({ code: 'PT409' });
    expect(f.remote.save).not.toHaveBeenCalled();
    expect(f.records.get(a.localId)?.syncState).toBe('CONFLICT');
    expect(f.records.get(a.localId)?.payload['content']).toBe('STALE A');
  });
  it('an older autosave cannot overwrite a later checkpoint while preparing local persistence', async () => {
    const f = fixture(), gate = deferred<unknown>();
    f.library.readDocument.mockReturnValueOnce(gate.promise);
    const old = input('OLD 🔥 e\u0301\r\n終  '), latest = input('NEW 🌌 e\u0301\r\n終  ');
    const saving = f.repository.save(old);
    await vi.waitFor(() => expect(f.library.readDocument).toHaveBeenCalledOnce());
    const capturing = f.repository.captureLocal(latest);
    // Allow the competing capture to advance if it is incorrectly on another queue.
    await new Promise(resolve => setTimeout(resolve, 0));
    gate.resolve(null);
    await Promise.all([saving, capturing]);
    const recovered = [...f.records.values()][0];
    expect(recovered.payload['content']).toBe(latest.plainText);
    expect(recovered.payload['contentJson']).toEqual(latest.contentJson);
    expect(recovered.payload['metadata']).toEqual(latest.metadata);
    expect(f.queue.has(recovered.localId)).toBe(true);
  });

  it('checkpoints continue committing while an earlier HTTP save is stalled', async () => {
    const f = fixture(), gate = deferred<never>();
    f.remote.save.mockReturnValueOnce(gate.promise);
    const saving = f.repository.save(input('SENT A'));
    await vi.waitFor(() => expect(f.remote.save).toHaveBeenCalledOnce());
    const latest = input('UNACKNOWLEDGED B 🔥\r\n');
    await f.repository.captureLocal(latest);
    const pending = [...f.records.values()][0];
    expect(pending.payload['content']).toBe(latest.plainText);
    gate.resolve({ id: 'd', version: 4, updatedAt: new Date() } as never);
    await saving;
    expect([...f.records.values()][0].payload['content']).toBe(latest.plainText);
    expect(f.queue.has(pending.localId)).toBe(true);
  });

  it('a deferred checkpoint cannot store account A text under account B', async () => {
    const f = fixture(), gate = deferred<unknown>();
    f.library.readDocument.mockReturnValueOnce(gate.promise);
    const capturing = f.repository.captureLocal(input('PRIVATE A 🔥'));
    const result = capturing.then(() => null, error => error);
    await vi.waitFor(() => expect(f.library.readDocument).toHaveBeenCalledOnce());
    f.switchTo('b'); gate.resolve(null);
    expect(await result).toBeInstanceOf(Error);
    expect([...f.records.values()].some(r => r.userId === 'b')).toBe(false);
    expect(f.remote.save).not.toHaveBeenCalled();
  });

  it('two queued saves rebase ACKs without leaving an acknowledged revision in the outbox', async () => {
    const f = fixture(), gate = deferred<never>();
    f.remote.save.mockReturnValueOnce(gate.promise);
    const a = f.repository.save(input('QUEUED A'));
    await vi.waitFor(() => expect(f.remote.save).toHaveBeenCalledOnce());
    const b = f.repository.save(input('QUEUED B'));
    await vi.waitFor(() => expect([...f.records.values()][0].payload['content']).toBe('QUEUED B'));
    gate.resolve({ id: 'd', version: 4, updatedAt: new Date() } as never);
    await Promise.all([a, b]);
    expect(f.remote.save.mock.calls.map(([save]) => save.expectedVersion)).toEqual([3, 4]);
    expect([...f.records.values()][0].baseVersion).toBe(5);
    expect([...f.records.values()][0].syncState).toBe('SYNCED');
    expect(f.queue.size).toBe(0);
  });

  it('uses a background ACK received before acquiring the foreground lease', async () => {
    const f = fixture(), gate = deferred<void>();
    const lease = withDocumentSaveLock('p:d', () => gate.promise);
    const saving = f.repository.save(input('BACKGROUND ACK'));
    await vi.waitFor(() => expect(f.records.size).toBe(1));
    await f.drafts.markSynced([...f.records.values()][0], { id: 'd', version: 4 });
    gate.resolve(); await lease; await saving;
    expect(f.remote.save).toHaveBeenCalledWith(expect.objectContaining({ expectedVersion: 4 }));
    expect([...f.records.values()][0].baseVersion).toBe(5);
    expect(f.queue.size).toBe(0);
  });

  it('a save waiting for the document lease cannot run as the next account', async () => {
    const f = fixture(), gate = deferred<never>();
    f.remote.save.mockReturnValueOnce(gate.promise);
    const first = f.repository.save(input('A first')).then(() => null, e => e);
    await vi.waitFor(() => expect(f.remote.save).toHaveBeenCalledOnce());
    const second = f.repository.save(input('A queued')).then(() => null, e => e);
    await new Promise(resolve => setTimeout(resolve, 0));
    f.switchTo('b'); gate.resolve({ id: 'd', version: 4, updatedAt: new Date() } as never);
    await Promise.all([first, second]);
    expect([...f.records.values()].some(r => r.userId === 'b')).toBe(false);
    expect(f.remote.save).toHaveBeenCalledOnce();
    expect(f.library.remember).not.toHaveBeenCalled();
  });

  it('keeps a large rich manuscript character-equivalent after an HTTP 500', async () => {
    const f = fixture(), text = 'HUGE 🌌 e\u0301\r\n終  '.repeat(120_000), snapshot = input(text);
    f.remote.save.mockRejectedValueOnce({ status: 500, message: 'server unavailable' });
    await expect(f.repository.save(snapshot)).rejects.toMatchObject({ name: 'OfflineSaveQueued' });
    const recovered = [...f.records.values()][0];
    expect(recovered.payload['content']).toBe(text);
    expect(recovered.payload['contentJson']).toEqual(snapshot.contentJson);
    expect(recovered.payload['metadata']).toEqual(snapshot.metadata);
    expect(f.queue.has(recovered.localId)).toBe(true);
  });

  it('does not send a save or erase its predecessor if local storage rejects the commit', async () => {
    const f = fixture(); await f.repository.captureLocal(input('ONLY DURABLE COPY'));
    f.persistence.commitRecord.mockRejectedValueOnce(new Error('QuotaExceededError'));
    await expect(f.repository.save(input('UNCOMMITTED CHANGE'))).rejects.toThrow('QuotaExceededError');
    expect([...f.records.values()][0].payload['content']).toBe('ONLY DURABLE COPY');
    expect(f.queue.size).toBe(1); expect(f.remote.save).not.toHaveBeenCalled();
  });

  it('does not cache a late remote response from A in account B', async () => {
    const f = fixture(), gate = deferred<unknown>();
    f.remote.get.mockReturnValueOnce(gate.promise);
    const reading = f.repository.get('p', 'd').then(() => null, e => e);
    await vi.waitFor(() => expect(f.remote.get).toHaveBeenCalledOnce());
    f.switchTo('b'); gate.resolve({ id: 'd', plainText: 'PRIVATE A RESPONSE' });
    expect(await reading).toBeInstanceOf(Error);
    expect(f.library.remember).not.toHaveBeenCalled();
  });
});
