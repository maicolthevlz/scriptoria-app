import '@angular/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../core/services';
import type { OfflineLibraryStore } from '../../domains/offline/offline-library.store';
import type { MediaStoragePort } from '../../domains/media/media-storage.port';
import { SupabaseFieldDefinitionRepository } from './supabase-field-definition.repository';
const definitions=[
 {id:'hidden',entityTypeId:'t',fieldKey:'secret',label:'Hidden',sectionKey:'BIO',position:0,isVisible:false},
 {id:'later',entityTypeId:'t',fieldKey:'custom',label:'Custom',sectionKey:'BIO',position:2,isVisible:true,validation:{unknown:['preserve']}},
 {id:'first',entityTypeId:'t',fieldKey:'name',label:'Name',sectionKey:'BIO',position:1,isVisible:true},
];
function fixture(){
 let owner='owner';const library={get:vi.fn(async()=>({userId:'owner',payload:definitions}))};
 const session={user:()=>({id:owner}),localAuthState:()=> 'SESSION_EXPIRED_OFFLINE'} as SessionService;
 const repo=new SupabaseFieldDefinitionRepository({} as MediaStoragePort,library as unknown as OfflineLibraryStore,session);
 const remote=vi.spyOn(repo,'listRemote').mockRejectedValue(new Error('Remote must not run'));
 return {repo,library,remote,session,changeAccount:()=>{owner='other';}};
}
afterEach(()=>vi.restoreAllMocks());
describe('downloaded field definitions',()=>{
 it('opens custom fields offline, preserves validation and filters section/visibility',async()=>{
  const s=fixture();
  expect((await s.repo.list({entityTypeId:'t',sectionKey:'BIO'})).map(field=>field.id)).toEqual(['first','later']);
  expect((await s.repo.list({entityTypeId:'t',includeHidden:true}))).toHaveLength(3);
  expect((await s.repo.list({entityTypeId:'t'}))[1].validation).toEqual({unknown:['preserve']});
  expect(s.remote).not.toHaveBeenCalled();
 });
 it('never turns an old download with no schema into an empty successful form',async()=>{
  const s=fixture();s.library.get.mockResolvedValue(null as never);
  await expect(s.repo.list({entityTypeId:'t'})).rejects.toMatchObject({context:'OFFLINE_DATA'});
  expect(s.remote).not.toHaveBeenCalled();
 });
 it('fails closed when the account changes while reading',async()=>{
  const s=fixture();s.library.get.mockImplementation(async()=>{s.changeAccount();return {userId:'owner',payload:definitions};});
  await expect(s.repo.list({entityTypeId:'t'})).rejects.toMatchObject({code:'42501'});
 });
 it('rejects fields belonging to a different type',async()=>{
  const s=fixture();await expect(s.repo.list({entityTypeId:'other'})).rejects.toMatchObject({context:'OFFLINE_DATA'});
 });
 it('does not use the local schema to mask a live permission denial',async()=>{
  const s=fixture();s.session.localAuthState=(()=> 'AUTHENTICATED_ONLINE') as SessionService['localAuthState'];
  s.remote.mockRejectedValue({code:'42501',message:'permission denied'});
  await expect(s.repo.list({entityTypeId:'t'})).rejects.toMatchObject({code:'42501'});expect(s.library.get).not.toHaveBeenCalled();
 });
});
