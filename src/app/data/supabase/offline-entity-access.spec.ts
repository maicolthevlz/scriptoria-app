import {Injector,runInInjectionContext} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
import {OfflineAwareEntityRepository} from './offline-aware-entity.repository';
import {SupabaseEntityRepository} from './supabase-entity.repository';
import {OfflineLibraryService} from '../../domains/offline/offline-library.service';
import {OfflineStoreService} from '../../domains/offline/offline-store.service';
import {SyncEngineService} from '../../domains/offline/sync-engine.service';
import {SessionService} from '../../core/services';

function fixture(error:unknown){
 const remote={list:vi.fn().mockRejectedValue(error),get:vi.fn().mockRejectedValue(error),listTypes:vi.fn().mockRejectedValue(error),ensureSystemType:vi.fn().mockRejectedValue(error)};
 const entity={id:'e',projectId:'p',name:'PRIVATE',typeKey:'CHARACTER',status:'ACTIVE'};
 const library={readEntityList:vi.fn().mockResolvedValue([entity]),readEntity:vi.fn().mockResolvedValue(entity),readEntityTypes:vi.fn().mockResolvedValue([{id:'t',typeKey:'CHARACTER'}])};
 const injector=Injector.create({providers:[{provide:SupabaseEntityRepository,useValue:remote},{provide:OfflineLibraryService,useValue:library},
  {provide:OfflineStoreService,useValue:{}},{provide:SyncEngineService,useValue:{}},{provide:SessionService,useValue:{user:()=>({id:'owner'})}}]});
 return {repository:runInInjectionContext(injector,()=>new OfflineAwareEntityRepository()),library,entity};
}
describe('entity cache is not permission authority',()=>{
 it.each([{status:403},{code:'42501'},{code:'PGRST116'},{status:404},{message:'unknown failure'}])('does not reveal cached entities/types after explicit denial or unknown failure %j',async error=>{
  const s=fixture(error);
  await expect(s.repository.list({projectId:'p'})).rejects.toBe(error);
  await expect(s.repository.get('p','e')).rejects.toBe(error);
  await expect(s.repository.listTypes('p')).rejects.toBe(error);
  await expect(s.repository.ensureSystemType('p','CHARACTER')).rejects.toBe(error);
  expect(s.library.readEntityList).not.toHaveBeenCalled();expect(s.library.readEntity).not.toHaveBeenCalled();expect(s.library.readEntityTypes).not.toHaveBeenCalled();
 });
 it.each([{status:500},new TypeError('Failed to fetch'),{status:401}])('keeps offline recovery for temporary network/server/auth failure %j',async error=>{
  const s=fixture(error);
  await expect(s.repository.get('p','e')).resolves.toBe(s.entity);
  await expect(s.repository.list({projectId:'p'})).resolves.toMatchObject({items:[s.entity]});
  await expect(s.repository.listTypes('p')).resolves.toHaveLength(1);
  await expect(s.repository.ensureSystemType('p','CHARACTER')).resolves.toMatchObject({id:'t'});
 });
 it('never uses an entity from another project for an offline fallback',async()=>{
  const error={status:500},s=fixture(error);
  await expect(s.repository.get('other-project','e')).rejects.toBe(error);
 });
});
