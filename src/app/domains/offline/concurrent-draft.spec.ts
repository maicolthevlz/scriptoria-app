import { describe, expect, it } from 'vitest';
import { concurrentDraftRecovery, OfflineRecord } from './offline.models';
import { OfflineStoreService } from './offline-store.service';

const draft = (writer: string, revision: string, content: string): OfflineRecord => ({
  localId: 'shared', localRevision: revision, userId: 'owner', projectId: 'project',
  remoteId: 'document', kind: 'CHAPTER', title: 'Capítulo',
  payload: { localWriterId: writer, content, contentJson: { type: 'doc', content }, metadata: { panel: '終' } },
  baseVersion: 10, serverUpdatedAt: null, syncState: 'PENDING', lastError: null,
  updatedAt: '2026-10-15T00:00:00.000Z',
});

describe('P0.3 displaced cross-tab drafts', () => {
  it('a late network failure cannot requeue a newer conflict', async () => {
    let current:OfflineRecord={...draft('B','two','B'),syncState:'CONFLICT',lastError:'Review both branches'};
    let queued:unknown='initial';
    const store=Object.assign(Object.create(OfflineStoreService.prototype),{
      session:{user:()=>({id:'owner'})},persistence:{getRecord:async()=>current,
        commitRecord:async(record:OfflineRecord,queue:unknown)=>{current=record;queued=queue;return true;}},
    }) as OfflineStoreService;
    await store.returnToLocal(draft('A','one','A'),'Old request failed');
    expect(current.syncState).toBe('CONFLICT');
    expect(current.payload['content']).toBe('B');
    expect(current.lastError).toBe('Review both branches');
    expect(queued).toBeNull();
  });
  it('preserves the exact displaced text, rich content and metadata with no automatic upload', () => {
    const a = draft('tab-A', 'revision-A', 'A 🔥 e\u0301\r\n終  ');
    const copy = concurrentDraftRecovery(a, draft('tab-B', 'revision-B', 'B'))!;
    expect(copy.payload).toMatchObject(a.payload);
    expect(copy).toMatchObject({ localId: 'revision-A', remoteId: null, baseVersion: null, syncState: 'CONFLICT' });
    expect(copy.payload['recoverySourceDocumentId']).toBe('document');
  });
  it('uses a stable revision identity for idempotent preservation', () => {
    const a = draft('A', 'revision-A', 'A'), b = draft('B', 'revision-B', 'B');
    expect(concurrentDraftRecovery(a, b)?.localId).toBe(concurrentDraftRecovery(a, b)?.localId);
  });
  it('does not create a history entry per keystroke in the same writer', () => {
    expect(concurrentDraftRecovery(draft('A', 'one', 'a'), draft('A', 'two', 'ab'))).toBeNull();
  });
  it('lets a restarted writer continue the exact durable revision it read', () => {
    const previous=draft('old-process','read-revision','Recovered text');
    const next=draft('new-process','next-revision','Continued text');
    next.payload['observedLocalRevision']='read-revision';
    expect(concurrentDraftRecovery(previous,next)).toBeNull();
  });
  it('preserves a displaced branch when another writer advanced after that read', () => {
    const current=draft('other-tab','newer-revision','Other tab text');
    const stale=draft('restarted-process','next-revision','My older branch');
    stale.payload['observedLocalRevision']='read-revision';
    expect(concurrentDraftRecovery(current,stale)?.payload['content']).toBe('Other tab text');
  });
  it('does not duplicate an acknowledgement of the same edit', () => {
    expect(concurrentDraftRecovery(draft('A', 'one', 'a'), draft('B', 'one', 'a'))).toBeNull();
  });
  it('does not mix projects, accounts or different documents', () => {
    const a = draft('A', 'one', 'A'), b = draft('B', 'two', 'B');
    for (const patch of [{ userId: 'other' }, { projectId: 'other' }, { remoteId: 'other' }])
      expect(concurrentDraftRecovery(a, { ...b, ...patch })).toBeNull();
  });
  it('preserves legacy pending drafts without a writer marker', () => {
    const a = draft('A', 'one', 'legacy'); delete a.payload['localWriterId'];
    expect(concurrentDraftRecovery(a, draft('B', 'two', 'new'))?.payload['content']).toBe('legacy');
  });
  it('keeps conflict and deletion intents for recovery without resurrecting them', () => {
    const a = { ...draft('A', 'one', 'unsent'), syncState: 'CONFLICT' as const };
    const copy = concurrentDraftRecovery(a, { ...draft('B', 'two', ''), payload: { localWriterId: 'B', deleted: true } });
    expect(copy?.payload['content']).toBe('unsent');
    expect(copy?.payload['deleted']).toBe(false);
  });
  it('does not archive already acknowledged prose or non-document records', () => {
    const a = draft('A', 'one', 'A'), b = draft('B', 'two', 'B');
    expect(concurrentDraftRecovery({ ...a, syncState: 'SYNCED' }, b)).toBeNull();
    expect(concurrentDraftRecovery({ ...a, kind: 'ENTITY_SHEET' }, b)).toBeNull();
    expect(concurrentDraftRecovery(null, b)).toBeNull();
  });
});
