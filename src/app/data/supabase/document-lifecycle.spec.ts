import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { SupabaseDocumentRepository } from './supabase-document.repository';
import { OfflineAwareDocumentRepository } from './offline-aware-document.repository';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';
import { OfflineLibraryService } from '../../domains/offline/offline-library.service';
import { OfflineStoreService } from '../../domains/offline/offline-store.service';
import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { OfflineRecord } from '../../domains/offline/offline.models';
import { NarrativeDocument } from '../../domains/documents/document.models';
import { SessionService } from '../../core/services';

const mocks=vi.hoisted(()=>({from:vi.fn()}));
vi.mock('../../core/services',()=>({supabase:{from:mocks.from}, SessionService: class {} }));

describe('version checked document trash and restore',()=>{
  function remote(data:unknown,error:unknown=null){
    const query={update:vi.fn(),eq:vi.fn(),select:vi.fn(),maybeSingle:vi.fn().mockResolvedValue({data,error})};
    for(const fn of [query.update,query.eq,query.select])fn.mockReturnValue(query);
    mocks.from.mockReset().mockReturnValue(query);
    const invalidation={projectChanged:vi.fn()};
    const repository=new SupabaseDocumentRepository(invalidation as unknown as ProjectReadInvalidationService);
    return {query,invalidation,repository};
  }
  it.each(['trash','restore'])('%s sends a server-side revision predicate, never an unguarded PATCH',async action=>{
    const s=remote({id:'d'});
    if(action==='trash')await s.repository.moveToTrash('p','d',7);else await s.repository.restore('p','d',7);
    expect(s.query.eq.mock.calls).toEqual([['project_id','p'],['id','d'],['version',7]]);
    expect(s.query.update).toHaveBeenCalledWith({status:action==='trash'?'TRASHED':'DRAFT'});
    expect(s.invalidation.projectChanged).toHaveBeenCalledWith('p');
  });
  it.each([0,-1,NaN,undefined])('fails closed for missing/invalid base %s',async version=>{
    const s=remote(null);
    await expect(s.repository.moveToTrash('p','d',version as number)).rejects.toMatchObject({code:'PT409'});
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it('acknowledges an already applied transition after a lost ACK',async()=>{
    const s=remote(null);vi.spyOn(s.repository,'get').mockResolvedValue({version:8,status:'TRASHED'} as NarrativeDocument);
    await s.repository.moveToTrash('p','d',7);expect(s.query.update).toHaveBeenCalledOnce();
  });
  it.each([{version:10,status:'TRASHED'},{version:8,status:'DRAFT'}])('rejects later edits / ABA cycles %j',async current=>{
    const s=remote(null);vi.spyOn(s.repository,'get').mockResolvedValue(current as NarrativeDocument);
    await expect(s.repository.moveToTrash('p','d',7)).rejects.toMatchObject({code:'PT409'});
    expect(s.invalidation.projectChanged).not.toHaveBeenCalled();
    expect(s.query.update).toHaveBeenCalledOnce();
  });
  it('never turns a permission failure into an idempotent acknowledgement',async()=>{
    const denied={code:'42501'},s=remote(null,denied),get=vi.spyOn(s.repository,'get');
    await expect(s.repository.restore('p','d',7)).rejects.toBe(denied);expect(get).not.toHaveBeenCalled();
  });
});

const copy:OfflineRecord={localId:'l',localRevision:'lr',projectId:'p',userId:'u',remoteId:'d',kind:'CHAPTER',title:'Unique',
  payload:{content:'UNIQUE 🌌 e\u0301\r\n終  ',contentJson:{type:'doc'},deleted:true},baseVersion:3,serverUpdatedAt:null,
  syncState:'PENDING',lastError:null,updatedAt:'2026-10-15T00:00:00Z'};
function local(){
  const remote={moveToTrash:vi.fn().mockResolvedValue(undefined),restore:vi.fn().mockResolvedValue(undefined)};
  const drafts={captureDelete:vi.fn().mockResolvedValue(copy),markSynced:vi.fn(),markConflict:vi.fn(),pendingForDocument:vi.fn().mockResolvedValue(null)};
  const library={readDocument:vi.fn().mockResolvedValue({projectId:'p',plainText:'cached',contentJson:{type:'doc'},metadata:{keep:true},version:5,documentType:'CHAPTER'}),forgetFromList:vi.fn()};
  const sync={kick:vi.fn()};
  const injector=Injector.create({providers:[{provide:SupabaseDocumentRepository,useValue:remote},{provide:OfflineStoreService,useValue:drafts},
    {provide:OfflineLibraryService,useValue:library},{provide:SyncEngineService,useValue:sync},
    {provide:SessionService,useValue:{user:()=>({id:'u'})}}]});
  return {repository:runInInjectionContext(injector,()=>new OfflineAwareDocumentRepository()),remote,drafts,library,sync};
}
describe('durable document lifecycle outbox',()=>{
  it('commits the deletion and full recovery snapshot BEFORE HTTP and keeps pending edits base',async()=>{
    const s=local();let commit!:(r:OfflineRecord)=>void;
    s.drafts.captureDelete.mockImplementation(()=>new Promise(resolve=>commit=resolve));
    const operation=s.repository.moveToTrash('p','d',5);
    await vi.waitFor(()=>expect(s.drafts.captureDelete).toHaveBeenCalledOnce());expect(s.remote.moveToTrash).not.toHaveBeenCalled();
    expect(s.drafts.captureDelete).toHaveBeenCalledWith(expect.objectContaining({baseVersion:5,snapshot:expect.objectContaining({content:'cached',metadata:{keep:true}})}));
    commit(copy);await operation;expect(s.remote.moveToTrash).toHaveBeenCalledWith('p','d',3);
    expect(s.drafts.markSynced).toHaveBeenCalledWith(copy,{id:'d'});
  });
  it('does not touch the server if durable local storage fails',async()=>{
    const s=local();s.drafts.captureDelete.mockRejectedValue(new Error('disk full'));
    await expect(s.repository.moveToTrash('p','d',3)).rejects.toThrow('disk full');expect(s.remote.moveToTrash).not.toHaveBeenCalled();
  });
  it.each(['PT409','42501','PT404'])('retains the copy as conflict, never ACKs/retries denial %s',async code=>{
    const s=local();s.remote.moveToTrash.mockRejectedValue({code});
    await expect(s.repository.moveToTrash('p','d',3)).rejects.toMatchObject({code});
    expect(s.drafts.markConflict).toHaveBeenCalledWith(copy,expect.any(String));
    expect(s.drafts.markSynced).not.toHaveBeenCalled();expect(s.sync.kick).not.toHaveBeenCalled();
  });
  it('keeps its existing DELETE queued after a network failure',async()=>{
    const s=local();s.remote.moveToTrash.mockRejectedValue(new TypeError('Failed to fetch'));
    await s.repository.moveToTrash('p','d',3);expect(s.sync.kick).toHaveBeenCalledOnce();
    expect(s.drafts.captureDelete).toHaveBeenCalledOnce();expect(s.drafts.markSynced).not.toHaveBeenCalled();
  });
  it.each([null,'CONFLICT'])('never guesses a newer revision for a legacy/pending conflict (%s)',async state=>{
    const s=local();s.drafts.captureDelete.mockResolvedValue({...copy,...(state===null?{baseVersion:null}:{syncState:'CONFLICT' as const})});
    await expect(s.repository.moveToTrash('p','d',3)).rejects.toMatchObject({code:'PT409'});expect(s.remote.moveToTrash).not.toHaveBeenCalled();
  });
  it('restore cannot overtake a pending offline delete or draft',async()=>{
    const s=local();s.drafts.pendingForDocument.mockResolvedValue(copy);
    await expect(s.repository.restore('p','d',3)).rejects.toMatchObject({code:'PT409'});expect(s.remote.restore).not.toHaveBeenCalled();
  });
  it('explicit online restore uses the actual selected revision',async()=>{
    const s=local();await s.repository.restore('p','d',9);expect(s.remote.restore).toHaveBeenCalledWith('p','d',9);expect(s.drafts.captureDelete).not.toHaveBeenCalled();
  });
});
