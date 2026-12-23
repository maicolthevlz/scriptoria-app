import '@angular/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapProject, ProjectRepository, SessionService, supabase } from './services';
import type { OfflineRecord } from '../domains/offline/offline.models';
import type { OfflineStoreService } from '../domains/offline/offline-store.service';
import type { OfflineLibraryStore } from '../domains/offline/offline-library.store';
import type { ClientReadCacheService } from './client-read-cache.service';
import type { ProjectReadInvalidationService } from '../data/project-read-invalidation.service';
import type { MediaStoragePort } from '../domains/media/media-storage.port';
import { mergeWorkspaceCatalog } from '../domains/offline/workspace-mutation';

const revision='2026-10-22T00:00:00.123456+00:00',nextRevision='2026-10-22T00:00:01.654321+00:00';
function fixture(){
 let owner='owner';
 const state={row:{id:'p',user_id:owner,title:'Original',project_type:'BOOK',status:'ACTIVE',config:{unknown:{preserve:['all']},experienceMode:'SIMPLE'},
  created_at:'2026-01-01',updated_at:revision} as Record<string,unknown>,race:false,missing:false};
 const writes:{mutation:Record<string,unknown>;filters:Record<string,unknown>}[]=[];
 vi.spyOn(supabase,'from').mockImplementation((()=>{
  const filters:Record<string,unknown>={};let mutation:Record<string,unknown>|undefined;
  const q={select:()=>q,eq:(key:string,value:unknown)=>{filters[key]=value;return q;},update:(value:Record<string,unknown>)=>{mutation=value;return q;},
   maybeSingle:async()=>{
    if(mutation){writes.push({mutation,filters:{...filters}});if(state.race||state.missing)return {data:null,error:null};
     state.row={...state.row,...mutation,updated_at:nextRevision};
    }
    return {data:state.missing?null:{...state.row},error:null};
   }};
  return q;
 }) as typeof supabase.from);
 const cached={project:mapProject(state.row as Parameters<typeof mapProject>[0]),modules:[]};
 const entry={key:'owner:PROJECT:p',userId:'owner',projectId:'p',id:'p',kind:'PROJECT',payload:cached,cachedAt:revision};
 const library={get:vi.fn(async()=>entry),put:vi.fn(async()=>{})};
 const offline={list:async()=>[],remove:vi.fn(async()=>{})};
 const repo=new ProjectRepository({} as ClientReadCacheService,{projectLibraryChanged:vi.fn()} as unknown as ProjectReadInvalidationService,
  {} as MediaStoragePort,library as unknown as OfflineLibraryStore,{user:()=>({id:owner})} as SessionService,offline as unknown as OfflineStoreService);
 const record:OfflineRecord={localId:'local',userId:'owner',projectId:'p',remoteId:'p',kind:'WORKSPACE',title:'New',
  payload:{target:'PROJECT',mutation:{title:'New'},configPatch:{experienceMode:'ADVANCED'},snapshot:cached.project},
  serverUpdatedAt:revision,baseVersion:null,syncState:'PENDING',lastError:null,updatedAt:revision,localRevision:'local-revision'};
 return {state,writes,repo,record,library,offline,changeAccount:()=>{owner='other';}};
}
afterEach(()=>vi.restoreAllMocks());
describe('workspace replay using existing Supabase tables with exact CAS',()=>{
 it('checks the exact timestamp and merges config without replacing unknown siblings',async()=>{
  const s=fixture();expect(await s.repo.syncWorkspace(s.record)).toEqual({id:'p',updatedAt:nextRevision});
  expect(s.writes).toHaveLength(1);expect(s.writes[0].filters).toMatchObject({id:'p',updated_at:revision});
  expect(s.state.row['config']).toEqual({unknown:{preserve:['all']},experienceMode:'ADVANCED'});
 });
 it('does not overwrite another device, including differences below Date precision',async()=>{
  const s=fixture();s.state.row['updated_at']='2026-10-22T00:00:00.123457+00:00';
  await expect(s.repo.syncWorkspace(s.record)).rejects.toMatchObject({code:'PT409'});expect(s.writes).toEqual([]);
 });
 it('recovers a lost ACK without issuing a second write',async()=>{
  const s=fixture();await s.repo.syncWorkspace(s.record);s.writes.length=0;
  await expect(s.repo.syncWorkspace(s.record)).resolves.toEqual({id:'p',updatedAt:nextRevision});expect(s.writes).toEqual([]);
 });
 it('never retries a read/write race as an unconditional overwrite',async()=>{
  const s=fixture();s.state.race=true;
  await expect(s.repo.syncWorkspace(s.record)).rejects.toMatchObject({code:'PT409'});expect(s.writes).toHaveLength(1);
  expect(s.writes[0].filters['updated_at']).toBe(revision);
 });
 it('binds explicit resolution to the remote revision actually compared',async()=>{
  const s=fixture();s.record.payload['resolutionBase']='stale';
  await expect(s.repo.syncWorkspace(s.record,true)).rejects.toMatchObject({code:'PT409'});expect(s.writes).toEqual([]);
 });
 it('retains the reviewed resolution base when a retry no longer has an in-memory force flag',async()=>{
  const s=fixture();s.state.row['updated_at']=nextRevision;s.record.payload['resolutionBase']=nextRevision;
  await expect(s.repo.syncWorkspace(s.record,false)).resolves.toMatchObject({id:'p'});
  expect(s.writes[0].filters['updated_at']).toBe(nextRevision);
 });
 it('keeps an offline rename discoverable when the server search returns no rows',()=>{
  const s=fixture(),project=mapProject(s.state.row as Parameters<typeof mapProject>[0]);
  expect(mergeWorkspaceCatalog([],[{...project,title:'Local 🌌'}],new Set(['p']),{search:'Local'},true)).toMatchObject([{id:'p',title:'Local 🌌'}]);
 });
 it('shows pending trash/restore in the correct catalogue without duplicating later pages',()=>{
  const s=fixture(),project=mapProject(s.state.row as Parameters<typeof mapProject>[0]),trash={...project,status:'TRASHED' as const};
  expect(mergeWorkspaceCatalog([trash],[],new Set(['p']),{status:'ACTIVE'},true)).toEqual([]);
  expect(mergeWorkspaceCatalog([],[trash],new Set(['p']),{status:'TRASHED'},true)).toHaveLength(1);
  expect(mergeWorkspaceCatalog([project],[],new Set(['p']),{status:'ACTIVE'},false)).toEqual([]);
 });
 it('retains a missing/deleted workspace instead of recreating it',async()=>{
  const s=fixture();s.state.missing=true;
  await expect(s.repo.syncWorkspace(s.record)).rejects.toMatchObject({code:'PT404'});expect(s.writes).toEqual([]);
 });
 it('never replays another account or owner fields injected into the local payload',async()=>{
  const s=fixture();s.changeAccount();
  await expect(s.repo.syncWorkspace(s.record)).rejects.toMatchObject({code:'42501'});expect(s.writes).toEqual([]);
 });
 it('rejects unknown disk mutation keys instead of acknowledging a partial patch',async()=>{
  const s=fixture();s.record.payload['mutation']={user_id:'other'};
  await expect(s.repo.syncWorkspace(s.record)).rejects.toMatchObject({code:'PT409'});expect(s.writes).toEqual([]);
 });
 it('checks module identity, project boundary and exact timestamp',async()=>{
  const s=fixture();s.state.row={id:'m',project_id:'p',module_key:'DOCUMENTS',display_name:'Manuscrito',config:{preserve:true},created_at:'2026-01-01',updated_at:revision};
  s.record.remoteId='m';s.record.payload={target:'MODULE',mutation:{display_name:'Texto'},configPatch:{}};
  await s.repo.syncWorkspace(s.record);
  expect(s.writes[0].filters).toEqual({id:'m',project_id:'p',updated_at:revision});
 });
 it('keeps the local conflict when persisting the chosen remote copy fails',async()=>{
  const s=fixture();s.library.put.mockRejectedValue(new Error('disk full'));
  await expect(s.repo.acceptWorkspaceRemote(s.record)).rejects.toThrow('disk full');expect(s.offline.remove).not.toHaveBeenCalled();
 });
});
