import '@angular/compiler';
import {DestroyRef,Injector,runInInjectionContext} from '@angular/core';
import {describe,it,expect,vi} from 'vitest';
import {ReferenceSuggestionService} from './reference-suggestion.service';
import {SessionService} from '../../core/services';
import {EntityRepository} from '../../data/repositories/entity.repository';
import {MediaRepository} from '../../data/repositories/media.repository';
import {ProjectTagRepository} from '../../data/repositories/project-tag.repository';
import type {NarrativeEntity,EntityPage} from '../entities/entity.models';
const row=(name:string,id=name):NarrativeEntity=>({id,projectId:'p',entityTypeId:'t',typeKey:'CHARACTER',name,aliases:['El Lobo'],slug:null,subtitle:null,summary:'',status:'ACTIVE',coverMediaId:null,sortOrder:0,data:{},isFavorite:false,isArchived:false,createdAt:new Date(),updatedAt:new Date()});
function harness(list=vi.fn(async()=>({items:[row('Kiba')],page:0,pageSize:50,hasMore:false}) as EntityPage)){
 let owner='a',change:()=>void=()=>{};const listTypes=vi.fn(async()=>[{typeKey:'CHARACTER',isEnabled:true}]);
 const injector=Injector.create({providers:[{provide:SessionService,useValue:{user:()=>({id:owner}),onUserChange:(fn:()=>void)=>{change=fn;return ()=>{};}}},{provide:DestroyRef,useValue:{onDestroy:()=>{}}},{provide:EntityRepository,useValue:{list,listTypes}},{provide:MediaRepository,useValue:{list:vi.fn(async()=>[])}},{provide:ProjectTagRepository,useValue:{list:vi.fn(async()=>[])} }]});
 const service=runInInjectionContext(injector,()=>new ReferenceSuggestionService());
 return {service,list,listTypes,switchOwner:(next:string)=>{owner=next;change();}};
}
describe('reference catalogue: isolation, revision guards, partial reads',()=>{
 it('bounds a large project to 24 types / 1200 sampled sources and reports excluded types',async()=>{
  const h=harness(vi.fn(async query=>({items:Array.from({length:50},(_,i)=>row(query.typeKey+'_'+i)),page:0,pageSize:50,hasMore:false})));
  h.listTypes.mockResolvedValueOnce(Array.from({length:25},(_,i)=>({typeKey:'CUSTOM_'+i,isEnabled:true})));
  await h.service.warm('large');expect(h.list).toHaveBeenCalledTimes(24);expect(h.service.getCachedCandidates('large')).toHaveLength(1200);expect(h.service.catalogueIsPartial('large')).toBe(true);expect(h.service.suggest('large','CUSTOM')).toHaveLength(8);
 });
 it('warms once and never queries the backend for a burst of keys',async()=>{const {service,list}=harness();await service.warm('p');for(let i=0;i<1000;i++)service.suggest('p','Ki');expect(list).toHaveBeenCalledTimes(1);});
 it('returns the complete bounded sample, not the eight menu results',async()=>{const h=harness(vi.fn(async()=>({items:Array.from({length:50},(_,i)=>row('Name'+i)),page:0,pageSize:50,hasMore:true})));await h.service.warm('p');expect(h.service.getCachedCandidates('p')).toHaveLength(50);expect(h.service.suggest('p','')).toHaveLength(8);expect(h.service.catalogueIsPartial('p')).toBe(true);});
 it('does not expose a catalogue from another project',async()=>{const h=harness();await h.service.warm('p');expect(h.service.getCachedCandidates('other')).toEqual([]);});
 it('drops both cached identities and usage on account changes',async()=>{const h=harness();await h.service.warm('p');h.service.rememberUsage('p','Kiba');h.switchOwner('b');expect(h.service.getCachedCandidates('p')).toEqual([]);});
 it('rejects a late warm response from the old account',async()=>{let complete!:(value:EntityPage)=>void;const h=harness(vi.fn(()=>new Promise<EntityPage>(resolve=>complete=resolve)));const pending=h.service.warm('p');await vi.waitFor(()=>expect(h.list).toHaveBeenCalled());h.switchOwner('b');complete({items:[row('Old owner')],page:0,pageSize:50,hasMore:false});await pending;expect(h.service.getCachedCandidates('p')).toEqual([]);});
 it('invalidated source reads cannot repopulate the newest revision',async()=>{let complete!:(value:EntityPage)=>void;const h=harness(vi.fn(()=>new Promise<EntityPage>(resolve=>complete=resolve)));const pending=h.service.warm('p');await vi.waitFor(()=>expect(h.list).toHaveBeenCalled());h.service.invalidate('p');complete({items:[row('Old name')],page:0,pageSize:50,hasMore:false});await pending;expect(h.service.getCachedCandidates('p')).toEqual([]);h.list.mockResolvedValueOnce({items:[row('New name')],page:0,pageSize:50,hasMore:false});await h.service.warm('p');expect(h.service.getCachedCandidates('p')[0].name).toBe('New name');});
 it('marks unavailable types as partial while retaining available sources',async()=>{const h=harness(vi.fn(async query=>{if(query.typeKey==='PLACE')throw Error('offline');return {items:[row('Kiba')],page:0,pageSize:50,hasMore:false};}));h.listTypes.mockResolvedValueOnce([{typeKey:'CHARACTER',isEnabled:true},{typeKey:'PLACE',isEnabled:true}]);await h.service.warm('p');expect(h.service.getCachedCandidates('p')[0].name).toBe('Kiba');expect(h.service.catalogueIsPartial('p')).toBe(true);});
 it('reload/reconnect can refresh the source through existing invalidation',async()=>{const h=harness();await h.service.warm('p');h.list.mockResolvedValueOnce({items:[],page:0,pageSize:50,hasMore:false});h.service.invalidate('p');await h.service.warm('p');expect(h.service.getCachedCandidates('p')).toEqual([]);expect(h.service.catalogueIsPartial('p')).toBe(false);});
});
