import {describe,it,expect,vi} from 'vitest';
import {OfflineSyncService} from './offline-sync.service';
const text='UNIQUE_OFFLINE 🌌 e\u0301\r\n終  ';
describe('project deletion versus offline outbox',()=>{
 it('defers Auth/network errors without changing or deleting local data',async()=>{
  const store={queue:vi.fn().mockResolvedValue([{localId:'local'}]),mediaUploads:vi.fn().mockResolvedValue([]),markConflict:vi.fn(),remove:vi.fn()};
  const projects={lifecycle:vi.fn().mockRejectedValue({code:'PT401'})};
  const sync=new OfflineSyncService(store as never,{} as never,{} as never,{} as never,undefined,projects as never);vi.spyOn(sync,'initialize').mockResolvedValue();
  await expect(sync.syncProject('project')).resolves.toEqual({synced:0,conflicts:0,deferred:1});expect(store.markConflict).not.toHaveBeenCalled();expect(store.remove).not.toHaveBeenCalled();
 });
 it.each(['DELETED','TRASHED','NOT_FOUND'])('preserves pending writing without uploading into %s',async state=>{
  const record={localId:'local',userId:'owner',projectId:'project',remoteId:null,kind:'CHAPTER',payload:{content:text},title:'Chapter',syncState:'PENDING',baseVersion:null};
  const store={queue:vi.fn().mockResolvedValue([{localId:'local'}]),mediaUploads:vi.fn().mockResolvedValue([]),get:vi.fn().mockResolvedValue(record),markSynced:vi.fn(),markConflict:vi.fn(),remove:vi.fn(),returnToLocal:vi.fn()};
  const documents={create:vi.fn().mockResolvedValue({id:'remote',version:1,updatedAt:new Date()})},projects={lifecycle:vi.fn().mockResolvedValue({state})};
  const sync=new OfflineSyncService(store as never,documents as never,{} as never,{} as never,undefined,projects as never);
  vi.spyOn(sync,'initialize').mockResolvedValue();
  await expect(sync.syncProject('project')).resolves.toEqual({synced:0,conflicts:1,deferred:0});
  expect(documents.create).not.toHaveBeenCalled();expect(store.markSynced).not.toHaveBeenCalled();expect(store.remove).not.toHaveBeenCalled();
  expect(store.markConflict).toHaveBeenCalledWith(record,expect.any(String));expect(record.payload.content).toBe(text);
 });
});
