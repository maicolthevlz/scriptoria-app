import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectRepository, SessionService, mapProject, supabase } from '../../core/services';
import { OfflineStoreService } from './offline-store.service';
import { OfflineLibraryStore } from './offline-library.store';
import { AndroidSqliteOfflinePersistence } from './android-sqlite-offline.persistence';
import { OfflineSyncService } from './offline-sync.service';
import type { IndexedDbOfflinePersistence } from './indexeddb-offline.persistence';
import type { ClientReadCacheService } from '../../core/client-read-cache.service';
import type { ProjectReadInvalidationService } from '../../data/project-read-invalidation.service';
import type { MediaStoragePort } from '../media/media-storage.port';
import type { SupabaseDocumentRepository } from '../../data/supabase/supabase-document.repository';
import type { SupabaseEntityRepository } from '../../data/supabase/supabase-entity.repository';
import type { QuickIdeaSyncRepository } from '../../data/repositories/quick-idea-sync.repository';

const bridge=vi.hoisted(()=>({connection:null as unknown}));
vi.mock('@capacitor-community/sqlite',()=>({CapacitorSQLite:{},SQLiteConnection:class{
 async checkConnectionsConsistency(){} async isConnection(){return {result:true};} async retrieveConnection(){return bridge.connection;}
}}));
let directory:string,revision:number,server:Record<string,unknown>,exists:boolean,fail:boolean,lostAck:boolean;
const databases:DatabaseSync[]=[],injectors:Injector[]=[];
const timestamp=()=>`2026-10-23T00:00:00.${String(revision).padStart(6,'0')}+00:00`;
async function client(name:string){
 const db=new DatabaseSync(join(directory,name+'.db'));databases.push(db);
 bridge.connection={isDBOpen:async()=>({result:true}),
  execute:async(sql:string,transaction=true)=>{if(transaction)db.exec('BEGIN IMMEDIATE');try{db.exec(sql);if(transaction)db.exec('COMMIT');}catch(error){if(transaction)db.exec('ROLLBACK');throw error;}},
  query:async(sql:string,values:unknown[]=[])=>({values:db.prepare(sql).all(...values as [])}),
  run:async(sql:string,values:unknown[]=[])=>{db.prepare(sql).run(...values as []);return {};},
  executeTransaction:async(statements:{statement:string;values?:unknown[]}[])=>{db.exec('BEGIN IMMEDIATE');try{for(const statement of statements)db.prepare(statement.statement).run(...(statement.values??[]) as []);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}}};
 const adapter=new AndroidSqliteOfflinePersistence();await adapter.listAllRecords();
 const session={user:()=>({id:'owner'})} as SessionService;
 const injector=Injector.create({providers:[{provide:SessionService,useValue:session}]});injectors.push(injector);
 const store=runInInjectionContext(injector,()=>new OfflineStoreService({} as IndexedDbOfflinePersistence,adapter));
 const library=new OfflineLibraryStore(adapter);
 const repository=new ProjectRepository({} as ClientReadCacheService,{projectLibraryChanged:vi.fn(),projectChanged:vi.fn()} as unknown as ProjectReadInvalidationService,
  {} as MediaStoragePort,library,session,store);
 const sync=new OfflineSyncService(store,{} as SupabaseDocumentRepository,{} as SupabaseEntityRepository,{} as QuickIdeaSyncRepository,undefined,repository,session);
 vi.spyOn(sync,'initialize').mockResolvedValue();
 return {db,adapter,store,library,repository,sync,async seed(){await library.put([{key:'owner:PROJECT:p',userId:'owner',projectId:'p',id:'p',kind:'PROJECT',payload:{project:mapProject(server as Parameters<typeof mapProject>[0]),modules:[]},cachedAt:timestamp()}]);}};
}
beforeEach(()=>{
 directory=mkdtempSync(join(tmpdir(),'scriptoria-two-clients-'));revision=1;exists=true;fail=false;lostAck=false;
 server={id:'p',user_id:'owner',title:'Original',project_type:'BOOK',status:'ACTIVE',config:{unknown:['preserve']},created_at:'2026-01-01',updated_at:timestamp()};
 vi.spyOn(Capacitor,'getPlatform').mockReturnValue('android');
 vi.spyOn(supabase,'rpc').mockImplementation((async()=>({data:{state:exists?server['status']:'DELETED',revision:server['updated_at']},error:null})) as typeof supabase.rpc);
 vi.spyOn(supabase,'from').mockImplementation((()=>{
  const filters:Record<string,unknown>={};let mutation:Record<string,unknown>|undefined;
  const q={eq:(key:string,value:unknown)=>{filters[key]=value;return q;},select:()=>q,update:(value:Record<string,unknown>)=>{mutation=value;return q;},maybeSingle:async()=>{
   if(mutation){
    if(fail)return {data:null,error:{code:'500',message:'Backend temporarily unavailable'}};
    if(!exists||filters['updated_at']!==server['updated_at'])return {data:null,error:null};
    server={...server,...mutation,updated_at:(revision++,timestamp())};
    if(lostAck){lostAck=false;throw new Error('Failed to fetch: ACK lost');}
   }
   return {data:exists?structuredClone(server):null,error:null};
  }};return q;
 }) as typeof supabase.from);
});
afterEach(()=>{for(const injector of injectors.splice(0))injector.destroy();for(const db of databases.splice(0))db.close();
 if(!resolve(directory).startsWith(resolve(tmpdir())+'/scriptoria-two-clients-')&&!resolve(directory).startsWith(join(resolve(tmpdir()),'scriptoria-two-clients-')))throw new Error('Unsafe fixture cleanup path');
 rmSync(directory,{recursive:true,force:true});vi.restoreAllMocks();});

describe('two independent durable clients against a controlled server (no phone, no real Supabase/RLS)',()=>{
 it('retains both versions when A syncs before B, including reopening B from disk',async()=>{
  const a=await client('a'),b=await client('b');await a.seed();await b.seed();
  await a.repository.update('p',{title:'Device A 🌌'});await b.repository.update('p',{title:'Device B 終'});
  expect(await a.sync.syncProject('p')).toMatchObject({synced:1,conflicts:0});
  expect(await b.sync.syncProject('p')).toMatchObject({synced:0,conflicts:1});expect(server['title']).toBe('Device A 🌌');
  const reopened=await client('b');
  expect((await reopened.repository.get('p')).project.title).toBe('Device B 終');
  expect((await reopened.store.list('p'))[0].syncState).toBe('CONFLICT');expect(await reopened.adapter.listQueue('p')).toEqual([]);
 });
 it('does not overwrite a third edit made after an explicit comparison',async()=>{
  const a=await client('a'),b=await client('b');await a.seed();await b.seed();
  await a.repository.update('p',{title:'A'});await b.repository.update('p',{title:'B'});await a.sync.syncProject('p');await b.sync.syncProject('p');
  const conflict=(await b.store.list('p'))[0],compared=await b.repository.readWorkspaceRemote(conflict);
  await b.store.enqueue(conflict,true,compared.revision);
  server={...server,title:'Third edit',updated_at:(revision++,timestamp())};
  expect(await b.sync.syncProject('p')).toMatchObject({conflicts:1,synced:0});expect(server['title']).toBe('Third edit');
 });
 it('recovers an ACK lost after server commit without applying a second mutation',async()=>{
  const a=await client('a');await a.seed();await a.repository.update('p',{title:'Durable'});lostAck=true;
  expect(await a.sync.syncProject('p')).toMatchObject({synced:0,deferred:1});expect(server['title']).toBe('Durable');
  const after=revision;await a.store.enqueueAllLocal('p');
  expect(await a.sync.syncProject('p')).toMatchObject({synced:1});expect(revision).toBe(after);
  expect((await a.store.list('p'))[0].syncState).toBe('SYNCED');expect(await a.adapter.listQueue('p')).toEqual([]);
 });
 it('preserves the local draft after backend failure and after server deletion',async()=>{
  const a=await client('a');await a.seed();await a.repository.update('p',{title:'Keep local'});fail=true;
  expect(await a.sync.syncProject('p')).toMatchObject({deferred:1,synced:0});
  expect(await a.adapter.listQueue('p')).toHaveLength(1);
  fail=false;exists=false;await a.store.enqueueAllLocal('p');
  expect(await a.sync.syncProject('p')).toMatchObject({conflicts:1,synced:0});
  const preserved=(await a.store.list('p'))[0];expect(preserved.payload['snapshot']).toMatchObject({title:'Keep local'});
  expect((await a.library.listByUser('owner')).filter(entry=>entry.kind==='PROJECT')).toEqual([]);
 });
 it('replays an offline restore before the trash fence blocks child operations',async()=>{
  const a=await client('a');server['status']='TRASHED';await a.seed();await a.repository.update('p',{status:'ACTIVE'});
  expect(await a.sync.syncProject('p')).toMatchObject({synced:1});expect(server['status']).toBe('ACTIVE');
 });
});
