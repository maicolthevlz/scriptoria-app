import { describe, expect, it, vi } from 'vitest';
import { OfflineSyncService } from './offline-sync.service';
import { OfflineStoreService } from './offline-store.service';
import { OfflineQueueItem, OfflineRecord } from './offline.models';
import { SupabaseDocumentRepository } from '../../data/supabase/supabase-document.repository';
import { SupabaseEntityRepository } from '../../data/supabase/supabase-entity.repository';
import { QuickIdeaSyncRepository } from '../../data/repositories/quick-idea-sync.repository';
import { Capacitor } from '@capacitor/core';
import { SessionService } from '../../core/services';
import { OfflineLibraryService } from './offline-library.service';

const revision='2026-10-22T12:00:00.123456+00:00';
function fixture(overrides:Partial<OfflineRecord>={}) {
  const record:OfflineRecord={localId:'local',localRevision:'edit',userId:'owner',projectId:'p',remoteId:'e',kind:'ENTITY_SHEET',title:'Elena',
    payload:{patch:{name:'Elena',data:{age:26}},snapshot:{data:{age:26,unknown:['keep']}}},baseVersion:null,serverUpdatedAt:revision,
    syncState:'PENDING',lastError:null,updatedAt:'2026-10-22T12:00:00Z',...overrides};
  const item:OfflineQueueItem={id:'local',localId:'local',userId:'owner',projectId:'p',operation:'UPSERT',force:false,createdAt:record.updatedAt};
  const store={queue:vi.fn(async()=>[item]),mediaUploads:vi.fn(async()=>[]),get:vi.fn(async()=>record),
    markSynced:vi.fn(async()=>{}),markConflict:vi.fn(async()=>{}),returnToLocal:vi.fn(async()=>{}),remove:vi.fn()};
  const server={id:'e',name:'Elena',data:{age:25,unknown:['keep']},status:'ACTIVE',updatedAt:new Date(revision),serverRevision:revision};
  const entities={get:vi.fn(async()=>server),update:vi.fn(async()=>({...server,data:{...server.data,age:26}}))};
  const service=new OfflineSyncService(store as unknown as OfflineStoreService,{} as SupabaseDocumentRepository,
    entities as unknown as SupabaseEntityRepository,{} as QuickIdeaSyncRepository);
  vi.spyOn(service,'initialize').mockResolvedValue();
  return {record,item,store,server,entities,service};
}
describe('local-first conflicts, replay and transient failures',()=>{
  it('pulls completed Android downloads after replay and skips partial downloads',async()=>{
    const s=fixture(),order:string[]=[];
    const platform=vi.spyOn(Capacitor,'getPlatform').mockReturnValue('android');
    const store={...s.store,listAll:async()=>[s.record],listAllMediaUploads:async()=>[],enqueueAllLocal:async()=>{},markSynced:vi.fn(async()=>{order.push('ACK');})};
    const library={refresh:vi.fn(async()=>{}),downloaded:()=>[{projectId:'p',complete:true},{projectId:'partial',complete:false}],
      download:vi.fn(async(projectId:string)=>{order.push('PULL '+projectId);return 1;})};
    const service=new OfflineSyncService(store as unknown as OfflineStoreService,{} as SupabaseDocumentRepository,
      s.entities as unknown as SupabaseEntityRepository,{} as QuickIdeaSyncRepository,undefined,undefined,
      {user:()=>({id:'owner'})} as unknown as SessionService,library as unknown as OfflineLibraryService);
    vi.spyOn(service,'initialize').mockResolvedValue();
    try {
      expect(await service.syncEverything()).toMatchObject({synced:1});
      expect(order).toEqual(['ACK','PULL p']);expect(library.download).toHaveBeenCalledTimes(1);
    } finally { platform.mockRestore(); }
  });
  it('retains PostgreSQL microseconds in the compare-and-swap write',async()=>{
    const s=fixture();expect(await s.service.syncProject('p')).toMatchObject({synced:1,conflicts:0});
    expect(s.entities.update).toHaveBeenCalledWith('p','e',{name:'Elena',data:{age:26,unknown:['keep']}},revision);
  });
  it('detects a revision changed only below JavaScript Date precision',async()=>{
    const s=fixture();s.server.serverRevision='2026-10-22T12:00:00.123457+00:00';
    expect(await s.service.syncProject('p')).toMatchObject({synced:0,conflicts:1});expect(s.entities.update).not.toHaveBeenCalled();
  });
  it('never retries a check/write race as an unconditional overwrite',async()=>{
    const s=fixture();s.entities.update.mockRejectedValue({code:'PT409',message:'Raced revision'});
    expect(await s.service.syncProject('p')).toMatchObject({synced:0,conflicts:1});
    expect(s.store.markConflict).toHaveBeenCalledWith(s.record,expect.any(String));expect(s.store.markSynced).not.toHaveBeenCalled();
  });
  it('acknowledges a lost ACK without writing when every intended value already exists',async()=>{
    const s=fixture();s.server.data.age=26;s.server.serverRevision='2026-10-22T12:01:00Z';
    expect(await s.service.syncProject('p')).toMatchObject({synced:1,conflicts:0});expect(s.entities.update).not.toHaveBeenCalled();
  });
  it('rejects an explicit resolution if another device edited after comparison',async()=>{
    const s=fixture({payload:{patch:{name:'Elena'},resolutionBase:'older'}});s.item.force=true;
    expect(await s.service.syncProject('p')).toMatchObject({synced:0,conflicts:1});expect(s.entities.update).not.toHaveBeenCalled();
  });
  it('keeps old unversioned records for review instead of overwriting newer server data',async()=>{
    const s=fixture({serverUpdatedAt:null});
    expect(await s.service.syncProject('p')).toMatchObject({synced:0,conflicts:1});expect(s.entities.update).not.toHaveBeenCalled();
  });
  it('never resurrects a remotely trashed entity',async()=>{
    const s=fixture();s.server.status='TRASHED';
    expect(await s.service.syncProject('p')).toMatchObject({synced:0,conflicts:1});expect(s.entities.update).not.toHaveBeenCalled();
  });
  it('does not turn a fetch failure into permanent physical offline state',async()=>{
    const s=fixture();s.entities.get.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await s.service.syncProject('p')).toMatchObject({synced:0,deferred:1});expect(s.service.online()).toBe(true);
    expect(await s.service.syncProject('p')).toMatchObject({synced:1});
  });
  it('retains an expired-session write as pending and requests reauthentication',async()=>{
    const s=fixture();s.entities.update.mockRejectedValueOnce({status:401,code:'PGRST301'});
    expect(await s.service.syncProject('p')).toMatchObject({synced:0,deferred:1});
    expect(s.service.requiresAuthentication()).toBe(true);expect(s.store.markConflict).not.toHaveBeenCalled();
    expect(s.store.markSynced).not.toHaveBeenCalled();
    expect(await s.service.syncProject('p')).toMatchObject({synced:1});expect(s.service.requiresAuthentication()).toBe(false);
  });
  it('creates an old idea with the same id after a lost confirmation',async()=>{
    const s=fixture({kind:'IDEA',remoteId:null,payload:{content:'  exact\r\n  '}});
    const ideas={create:vi.fn().mockRejectedValue({code:'23505'}),get:vi.fn().mockResolvedValue({id:'local',title:'Elena',content:'  exact\r\n  ',updatedAt:revision})};
    const service=new OfflineSyncService(s.store as unknown as OfflineStoreService,{} as SupabaseDocumentRepository,
      {} as SupabaseEntityRepository,ideas as unknown as QuickIdeaSyncRepository);vi.spyOn(service,'initialize').mockResolvedValue();
    expect(await service.syncProject('p')).toMatchObject({synced:1,conflicts:0});
    expect(ideas.create).toHaveBeenCalledWith('p','Elena','  exact\r\n  ','local');
  });
});
