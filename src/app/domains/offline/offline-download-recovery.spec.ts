import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { OfflineLibraryService } from './offline-library.service';
import { OfflineLibraryStore } from './offline-library.store';
import { LibraryEntry, libraryKey } from './offline-library';
import { ProjectRepository, SessionService } from '../../core/services';
import { SupabaseDocumentRepository } from '../../data/supabase/supabase-document.repository';
import { SupabaseEntityRepository } from '../../data/supabase/supabase-entity.repository';
import { SupabaseFieldDefinitionRepository } from '../../data/supabase/supabase-field-definition.repository';

function fixture(count:number,missing?:string,withFields=false) {
  const entries=new Map<string,LibraryEntry>();
  const store={put:vi.fn(async(items:LibraryEntry[])=>{for(const entry of items)entries.set(entry.key,structuredClone(entry));}),
    listByUser:vi.fn(async(user:string)=>[...entries.values()].filter(entry=>entry.userId===user))};
  const projects={get:vi.fn(async()=>({project:{id:'p',title:'Downloaded'},modules:[]}))};
  const fields={listRemote:vi.fn(async(_query:unknown,pagination:{offset:number})=>pagination.offset===0?[{id:'f',entityTypeId:'t',fieldKey:'custom',label:'Custom',isVisible:false}]:[])};
  const documents={list:vi.fn(async(query:{page:number;pageSize:number})=>{
    const from=query.page*query.pageSize;
    return {items:Array.from({length:Math.min(query.pageSize,count-from)},(_,index)=>({id:String(from+index)})),hasMore:from+query.pageSize<count};
  }),get:vi.fn(async(_project:string,id:string)=>{
    if(id===missing)throw new Error('Network interrupted');return {id,plainText:'EXACT '+id,metadata:{keep:true}};
  })};
  const injector=Injector.create({providers:[{provide:OfflineLibraryStore,useValue:store},{provide:SessionService,useValue:{user:()=>({id:'owner'})}},
    {provide:ProjectRepository,useValue:projects},{provide:SupabaseDocumentRepository,useValue:documents},
    {provide:SupabaseEntityRepository,useValue:{list:async()=>({items:[],hasMore:false}),listTypes:async()=>withFields?[{id:'t',projectId:'p'}]:[]}},
    {provide:SupabaseFieldDefinitionRepository,useValue:fields}]});
  return {service:runInInjectionContext(injector,()=>new OfflineLibraryService()),entries,documents,projects,fields,injector};
}
describe('download recovery and honest completeness',()=>{
  it('downloads all field definitions, including hidden ones, with the entity types',async()=>{
    const s=fixture(1,undefined,true);
    try{
      await s.service.download('p');
      expect(s.fields.listRemote).toHaveBeenCalledWith({entityTypeId:'t',includeHidden:true},{offset:0,limit:100});
      expect(s.fields.listRemote).toHaveBeenCalledWith({entityTypeId:'t',includeHidden:true},{offset:1,limit:100});
      expect(s.entries.get(libraryKey('owner','FIELD_DEFINITIONS','t'))?.payload).toEqual([{id:'f',entityTypeId:'t',fieldKey:'custom',label:'Custom',isVisible:false}]);
      expect(s.service.downloaded()[0].complete).toBe(true);
    }finally{s.injector.destroy();}
  });
  it('reports missing field definitions as partial while retaining downloaded manuscript',async()=>{
    const s=fixture(1,undefined,true);s.fields.listRemote.mockRejectedValue(new Error('Backend unavailable'));
    try{
      await s.service.download('p');expect(s.service.downloaded()[0].complete).toBe(false);
      expect(s.entries.get(libraryKey('owner','DOCUMENT','0'))).toBeDefined();
      expect(s.entries.get(libraryKey('owner','DOWNLOAD_STATUS','p'))?.payload).toMatchObject({missingFields:true});
    }finally{s.injector.destroy();}
  });
  it('walks server pagination instead of calling a capped endpoint once',async()=>{
    const s=fixture(51);
    try {
      expect(await s.service.download('p')).toBe(51);expect(s.documents.list).toHaveBeenCalledTimes(2);
      expect(s.projects.get).toHaveBeenCalledWith('p',{fresh:true});
      expect([...s.entries.values()].filter(entry=>entry.kind==='DOCUMENT')).toHaveLength(51);
      expect(s.service.downloaded()[0].complete).toBe(true);
    } finally {s.injector.destroy();}
  });
  it('keeps completed pieces durable and reports a missing chapter as partial',async()=>{
    const s=fixture(3,'1');
    try {
      expect(await s.service.download('p')).toBe(2);
      expect(s.entries.get(libraryKey('owner','DOCUMENT','0'))?.payload).toMatchObject({plainText:'EXACT 0'});
      expect(s.entries.get(libraryKey('owner','DOCUMENT','2'))).toBeDefined();
      expect(s.service.downloaded()[0].complete).toBe(false);expect(s.service.error()).toContain('parcial');
    } finally {s.injector.destroy();}
  });
});
