import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AndroidSqliteOfflinePersistence } from './android-sqlite-offline.persistence';
import { IndexedDbOfflinePersistence } from './indexeddb-offline.persistence';
import { OfflineStoreService } from './offline-store.service';
import { OfflineLibraryStore } from './offline-library.store';
import { OfflineLibraryService } from './offline-library.service';
import { LibraryEntry, libraryKey } from './offline-library';
import { SessionService, ProjectRepository, mapProject, supabase } from '../../core/services';
import type { ClientReadCacheService } from '../../core/client-read-cache.service';
import type { ProjectReadInvalidationService } from '../../data/project-read-invalidation.service';
import type { MediaStoragePort } from '../media/media-storage.port';
import type { ProjectModule } from '../../shared/models';
import { OfflineAwareDocumentRepository, OfflineSaveQueued } from '../../data/supabase/offline-aware-document.repository';
import { SupabaseDocumentRepository } from '../../data/supabase/supabase-document.repository';
import { OfflineAwareEntityRepository } from '../../data/supabase/offline-aware-entity.repository';
import { SupabaseEntityRepository } from '../../data/supabase/supabase-entity.repository';
import { SupabaseFieldDefinitionRepository } from '../../data/supabase/supabase-field-definition.repository';
import { SyncEngineService } from './sync-engine.service';
import { SaveDocumentInput } from '../documents/document.models';
import { NarrativeEntity } from '../entities/entity.models';

const bridge = vi.hoisted(() => ({ connection: null as unknown, failQueue: false }));
vi.mock('@capacitor-community/sqlite', () => ({ CapacitorSQLite: {}, SQLiteConnection: class {
  async checkConnectionsConsistency() {}
  async isConnection() { return { result:true }; }
  async retrieveConnection() { return bridge.connection; }
} }));

let directory: string, path: string, db: DatabaseSync;
const injectors: Injector[] = [];
let owner = 'owner';
function connect(): AndroidSqliteOfflinePersistence {
  db = new DatabaseSync(path);
  bridge.connection = {
    isDBOpen: async () => ({result:true}),
    execute: async (sql: string, transaction = true) => {
      if (transaction) db.exec('BEGIN IMMEDIATE');
      try { db.exec(sql); if (transaction) db.exec('COMMIT'); }
      catch (error) { if (transaction) db.exec('ROLLBACK'); throw error; }
      return {};
    },
    query: async (sql: string, args: unknown[] = []) => ({ values:db.prepare(sql).all(...args as []) }),
    run: async (sql: string, args: unknown[] = []) => { db.prepare(sql).run(...args as []); return {}; },
    executeTransaction: async (statements: {statement:string;values?:unknown[]}[]) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const statement of statements) {
          if (bridge.failQueue && statement.statement.startsWith('INSERT INTO sync_queue')) throw new Error('Simulated disk failure during outbox commit');
          if (statement.values) db.prepare(statement.statement).run(...statement.values as []);
          else db.exec(statement.statement);
        }
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      return {};
    },
  };
  return new AndroidSqliteOfflinePersistence();
}
function services(adapter: AndroidSqliteOfflinePersistence) {
  const injector = Injector.create({providers:[{provide:SessionService,useValue:{user:()=>({id:owner})}}]});
  injectors.push(injector);
  const store = runInInjectionContext(injector,() => new OfflineStoreService({} as IndexedDbOfflinePersistence,adapter));
  const cache = new OfflineLibraryStore(adapter);
  const library = {
    readDocument: async (id:string) => (await cache.get(owner,'DOCUMENT',id))?.payload ?? null,
    readDocumentList: async (id:string) => (await cache.get(owner,'DOCUMENT_LIST',id))?.payload ?? null,
    readEntity: async (id:string) => (await cache.get(owner,'ENTITY',id))?.payload ?? null,
    readEntityList: async (id:string) => (await cache.get(owner,'ENTITY_LIST',id))?.payload ?? null,
    remember: async (projectId:string,kind:LibraryEntry['kind'],id:string,payload:unknown) => cache.put([entry(kind,id,payload,projectId)]),
    mergeList: async () => {},
  };
  const sync = {kick:vi.fn(),watch:vi.fn().mockResolvedValue(undefined)};
  const remoteDocument = {save:vi.fn(() => new Promise(() => {})),get:vi.fn(() => new Promise(() => {}))};
  const remoteEntity = {create:vi.fn(() => new Promise(() => {})),update:vi.fn(() => new Promise(() => {})),patchData:vi.fn(() => new Promise(() => {}))};
  const repositories = Injector.create({providers:[
    {provide:SessionService,useValue:{user:()=>({id:owner})}},
    {provide:OfflineStoreService,useValue:store},{provide:OfflineLibraryService,useValue:library},
    {provide:SyncEngineService,useValue:sync},{provide:SupabaseDocumentRepository,useValue:remoteDocument},
    {provide:SupabaseEntityRepository,useValue:remoteEntity},
  ]});
  injectors.push(repositories);
  return {store,cache,library,sync,remoteDocument,remoteEntity,
    documents:runInInjectionContext(repositories,() => new OfflineAwareDocumentRepository()),
    entities:runInInjectionContext(repositories,() => new OfflineAwareEntityRepository())};
}
function entry(kind:LibraryEntry['kind'],id:string,payload:unknown,projectId='p'):LibraryEntry {
  return {key:libraryKey(owner,kind,id),userId:owner,projectId,kind,id,payload,cachedAt:new Date().toISOString()};
}
const text = '  MANUSCRITO 🌌 e\u0301\r\n終  ';
const save:SaveDocumentInput = {projectId:'p',documentId:'d',expectedVersion:3,title:'Local',summary:'',plainText:text,
  contentJson:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text}]}]},
  metadata:{specialized:{panels:[{id:'panel',unknown:['keep']}]},extension:{keep:true}},status:'DRAFT',writingStatus:'DRAFT'};
const entity:NarrativeEntity = {id:'e',projectId:'p',entityTypeId:'type',typeKey:'CHARACTER',name:'Elena',aliases:['La mayor'],slug:null,
  subtitle:null,summary:null,status:'ACTIVE',coverMediaId:null,sortOrder:0,data:{age:25,unknown:{keep:['all']}},isFavorite:false,isArchived:false,
  createdAt:new Date('2026-01-01'),updatedAt:new Date('2026-01-01'),serverRevision:'2026-01-01T00:00:00.123456+00:00'};

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(),'scriptoria-native-'));
  path = join(directory,'offline.db'); owner='owner'; bridge.failQueue=false;
  vi.spyOn(Capacitor,'getPlatform').mockReturnValue('android');
});
afterEach(() => {
  for (const injector of injectors.splice(0)) injector.destroy();
  db?.close();
  for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(path+suffix,{force:true});
  rmdirSync(directory); vi.restoreAllMocks();
});

describe('Android repositories + production adapter, actual file-backed SQLite', () => {
  function workspace(s:ReturnType<typeof services>){
    return new ProjectRepository({} as ClientReadCacheService,{projectLibraryChanged:vi.fn(),projectChanged:vi.fn()} as unknown as ProjectReadInvalidationService,
      {} as MediaStoragePort,s.cache,{user:()=>({id:owner})} as SessionService,s.store);
  }
  const project=mapProject({id:'p',user_id:'owner',title:'Novela',project_type:'BOOK',status:'ACTIVE',
    config:{formatKey:'NOVEL',experienceMode:'SIMPLE',unknown:{preserve:['all']}},created_at:'2026-01-01',updated_at:'2026-10-22T00:00:00.123456+00:00'} as Parameters<typeof mapProject>[0]);
  const module={id:'m',projectId:'p',name:'Manuscrito',key:'DOCUMENTS',config:{unknown:['keep']},
    viewMode:'GRID',createdAt:new Date('2026-01-01'),updatedAt:new Date('2026-10-22'),revisionToken:'2026-10-22T00:00:00.654321+00:00'} as ProjectModule;

  it('commits project/module settings before HTTP and reopens them from file-backed SQLite',async()=>{
    let adapter=connect(),s=services(adapter);
    await s.cache.put([entry('PROJECT','p',{project,modules:[module]})]);
    const remote=vi.spyOn(supabase,'from').mockImplementation(()=>{throw new Error('HTTP must not run');});
    let repo=workspace(s);
    await repo.update('p',{title:'  Mi obra 🌌  ',experienceMode:'ADVANCED'});
    await repo.mergeConfig('p',{goal:{words:5000}});
    await repo.updateModule('p','m',{name:'Mi manuscrito',viewMode:'LIST'});
    expect((await repo.get('p')).project.title).toBe('Mi obra 🌌');
    expect((await repo.readConfig('p'))['unknown']).toEqual({preserve:['all']});
    expect(await adapter.listQueue('p')).toHaveLength(2);
    db.close();adapter=connect();s=services(adapter);repo=workspace(s);
    const restored=await repo.get('p');
    expect(restored.project).toMatchObject({title:'Mi obra 🌌',experienceMode:'ADVANCED'});
    expect(restored.modules[0]).toMatchObject({name:'Mi manuscrito',viewMode:'LIST',config:{unknown:['keep']}});
    expect((await repo.readConfig('p'))['goal']).toEqual({words:5000});
    const records=await s.store.list('p');
    expect(records.find(record=>record.payload['target']==='PROJECT')?.serverUpdatedAt).toBe(project.revisionToken);
    expect(records.find(record=>record.payload['target']==='MODULE')?.serverUpdatedAt).toBe(module.revisionToken);
    expect(remote).not.toHaveBeenCalled();
  });

  it('reopens downloaded custom field definitions from native SQLite without HTTP',async()=>{
    let adapter=connect(),s=services(adapter);
    await s.cache.put([entry('FIELD_DEFINITIONS','type',[{id:'field',entityTypeId:'type',fieldKey:'custom',label:'Custom 🌌',sectionKey:'CUSTOM',fieldType:'SHORT_TEXT',isVisible:true,position:0,validation:{unknown:['keep']}}])]);
    db.close();adapter=connect();s=services(adapter);
    const repo=new SupabaseFieldDefinitionRepository({} as MediaStoragePort,s.cache,{user:()=>({id:owner}),localAuthState:()=> 'SESSION_EXPIRED_OFFLINE'} as SessionService);
    const remote=vi.spyOn(repo,'listRemote').mockRejectedValue(new Error('Must not request server'));
    expect(await repo.list({entityTypeId:'type',sectionKey:'CUSTOM'})).toMatchObject([{label:'Custom 🌌',validation:{unknown:['keep']}}]);
    expect(remote).not.toHaveBeenCalled();
  });

  it('does not acknowledge project settings when record/outbox commit fails',async()=>{
    const adapter=connect(),s=services(adapter);await s.cache.put([entry('PROJECT','p',{project,modules:[module]})]);
    const repo=workspace(s);await repo.update('p',{title:'Confirmed'});
    bridge.failQueue=true;
    await expect(repo.update('p',{title:'UNCOMMITTED'})).rejects.toThrow('disk failure');
    bridge.failQueue=false;
    expect((await repo.get('p')).project.title).toBe('Confirmed');
    expect(await adapter.listQueue('p')).toHaveLength(1);
  });

  it('continues settings after ACK even when the disposable library was not refreshed',async()=>{
    const adapter=connect(),s=services(adapter);await s.cache.put([entry('PROJECT','p',{project,modules:[module]})]);
    const repo=workspace(s);await repo.update('p',{title:'Confirmed'});
    const record=(await s.store.list('p'))[0],ack='2026-10-23T00:00:00.789123+00:00';
    await s.store.markSynced(record,{id:'p',updatedAt:ack});
    expect((await repo.get('p')).project.revisionToken).toBe(ack);
    await repo.update('p',{title:'Continued'});
    expect((await s.store.list('p'))[0].serverUpdatedAt).toBe(ack);
    expect((await repo.get('p')).project.title).toBe('Continued');
  });

  it('rejects stale local workspace writers and compares initial absence atomically',async()=>{
    const adapter=connect(),s=services(adapter);
    const record=await s.store.captureWorkspace({ownerId:owner,projectId:'p',target:'PROJECT',snapshot:project,mutation:{title:'First'}});
    await expect(s.store.captureWorkspace({ownerId:owner,projectId:'p',target:'PROJECT',snapshot:project,mutation:{title:'Stale'}})).rejects.toMatchObject({code:'PT409'});
    expect(await adapter.commitRecord({...record,title:'Overwrite'},undefined,null)).toBe(false);
    expect((await s.store.get(record.localId))?.payload['mutation']).toEqual({title:'First'});
    owner='other';
    await expect(s.store.captureWorkspace({ownerId:'owner',projectId:'p',target:'PROJECT',snapshot:project,mutation:{title:'Other'}})).rejects.toThrow('cuenta');
    expect(await s.store.list('p')).toEqual([]);
  });
  it('acknowledges the local manuscript without waiting for a server, and reopens exact bytes/metadata/outbox',async () => {
    let adapter=connect(), s=services(adapter);
    await expect(s.documents.save(save)).rejects.toBeInstanceOf(OfflineSaveQueued);
    expect(s.remoteDocument.save).not.toHaveBeenCalled();
    const pending=(await s.store.list('p'))[0];
    expect(pending.payload['content']).toBe(text); expect(await adapter.listQueue('p')).toHaveLength(1);
    db.close(); adapter=connect(); s=services(adapter);
    const restored=(await s.store.list('p'))[0];
    expect(restored.payload['content']).toBe(text); expect(restored.payload['metadata']).toEqual(save.metadata);
    expect(restored.payload['contentJson']).toEqual(save.contentJson);
    expect((await s.documents.get('p','d')).plainText).toBe(text);
    expect(s.remoteDocument.get).not.toHaveBeenCalled();
    expect((await adapter.listQueue('p'))[0].localId).toBe(pending.localId);
  });

  it('rolls back record, recovery mirror and queue together on a disk failure',async () => {
    const adapter=connect(),s=services(adapter);
    await expect(s.documents.save(save)).rejects.toBeInstanceOf(OfflineSaveQueued);
    bridge.failQueue=true;
    await expect(s.documents.save({...save,plainText:'UNCOMMITTED'})).rejects.toThrow('disk failure');
    bridge.failQueue=false;
    expect((await s.store.list('p'))[0].payload['content']).toBe(text);
    expect(await adapter.listQueue('p')).toHaveLength(1);
    expect(s.remoteDocument.save).not.toHaveBeenCalled();
  });

  it('continues a recovered manuscript after restart while still detecting a stale second writer',async()=>{
    let adapter=connect(),s=services(adapter);
    await expect(s.documents.save(save)).rejects.toBeInstanceOf(OfflineSaveQueued);
    db.close();adapter=connect();s=services(adapter);
    const read=await s.documents.get('p','d');
    expect(read.localRevision).toBe((await s.store.list('p'))[0].localRevision);
    const other=services(adapter),stale=await other.documents.get('p','d');
    await expect(s.documents.save({...save,observedLocalRevision:read.localRevision,plainText:text+' continued'})).rejects.toBeInstanceOf(OfflineSaveQueued);
    expect((await s.store.pendingForDocument('d'))?.syncState).toBe('PENDING');
    expect(await adapter.listQueue('p')).toHaveLength(1);
    await expect(other.documents.save({...save,observedLocalRevision:stale.localRevision,plainText:'Stale other writer'})).rejects.toMatchObject({code:'PT409'});
    const records=await adapter.listAllRecords();
    expect(records.some(record=>record.payload['content']===text+' continued'&&record.syncState==='CONFLICT')).toBe(true);
    expect(await adapter.listQueue('p')).toHaveLength(0);
  });

  it('preserves two concurrent sheet patches and the original microsecond revision after reopen',async () => {
    let adapter=connect(),s=services(adapter);
    await s.cache.put([entry('ENTITY','e',entity),entry('ENTITY_LIST','p',[entity])]);
    await Promise.all([s.entities.patchData('p','e',{age:26}),s.entities.patchData('p','e',{height:170})]);
    expect(s.remoteEntity.patchData).not.toHaveBeenCalled();
    db.close();adapter=connect();s=services(adapter);
    const reopened=await s.entities.get('p','e');
    expect(reopened.data).toEqual({...entity.data,age:26,height:170});
    expect((await s.store.list('p'))[0].serverUpdatedAt).toBe(entity.serverRevision);
    expect(await adapter.listQueue('p')).toHaveLength(1);
    owner='other'; expect(await s.store.list('p')).toEqual([]); expect(await s.cache.listByUser('other')).toEqual([]);
  });

  it('creates a sheet locally and retains its client identity after restart',async () => {
    let adapter=connect(),s=services(adapter);
    const created=await s.entities.create({id:'stable-sheet',projectId:'p',entityTypeId:'type',typeKey:'CHARACTER',name:'Nueva',data:{unknown:['keep']}});
    expect(created.id).toBe('stable-sheet'); expect(s.remoteEntity.create).not.toHaveBeenCalled();
    db.close();adapter=connect();s=services(adapter);
    expect((await s.entities.get('p','stable-sheet')).data).toEqual({unknown:['keep']});
    expect((await s.entities.list({projectId:'p'})).items.map(item=>item.id)).toContain('stable-sheet');
  });

  it('imports the previous library additively once, retaining native versions and deletion fences',async () => {
    let adapter=connect();
    await adapter.putLibrary([entry('DOCUMENT','d',{plainText:'NATIVE'})]);
    const old=entry('DOCUMENT','d',{plainText:'OLD'});
    await adapter.putLibrary([old,entry('PROJECT','p',{title:'Cached'})],true);
    expect((await adapter.getLibrary('owner','DOCUMENT','d'))?.payload).toEqual({plainText:'NATIVE'});
    await adapter.putLibrary([entry('PROJECT_DELETION','p',{deleted:true})]);
    db.close();adapter=connect();
    await adapter.putLibrary([old]);
    expect(await adapter.getLibrary('owner','DOCUMENT','d')).toBeNull();
    await adapter.removeLibrary('owner','p');
    expect(await adapter.getLibrary('owner','PROJECT_DELETION','p')).not.toBeNull();
    expect(await adapter.libraryMigrated()).toBe(true);
    await adapter.putLibrary([old],true);
    expect(await adapter.listLibrary('owner')).toEqual([]);
  });

  it('recovers image bytes from SQLite after the original File and adapter disappear',async () => {
    let adapter=connect(),s=services(adapter);
    const bytes=Uint8Array.from([0,255,17,31,128,0]);
    await s.store.captureMediaUpload({projectId:'p',mediaId:'stable-media',file:new File([bytes],'image.webp',{type:'image/webp'}),
      prepared:{originalFileName:'camera.jpg',originalMimeType:'image/jpeg',originalSizeBytes:30,width:1,height:1,originalWidth:1,originalHeight:1,compressed:true}});
    db.close();adapter=connect();s=services(adapter);
    const restored=(await s.store.mediaUploads('p'))[0];
    expect(restored.id).toBe('stable-media');expect(new Uint8Array(await restored.file.arrayBuffer())).toEqual(bytes);
  });

  it('recovers a corrupted manuscript from its committed mirror without sending empty content',async()=>{
    const adapter=connect(),s=services(adapter);
    await expect(s.documents.save(save)).rejects.toBeInstanceOf(OfflineSaveQueued);
    const record=(await s.store.list('p'))[0];
    db.prepare('UPDATE offline_records SET payload=? WHERE local_id=?').run('{CORRUPT',record.localId);
    const recovered=await adapter.getRecord(record.localId);
    expect(recovered?.payload['content']).toBe(text);expect(recovered?.syncState).toBe('CONFLICT');
    expect(s.remoteDocument.save).not.toHaveBeenCalled();
  });

  it('retains pending image permissions and bytes across SQLite reopen without crossing accounts',async()=>{
    let adapter=connect(),s=services(adapter);const bytes=new Uint8Array([4,0,255,32]);
    await s.store.captureMediaUpload({projectId:'p',mediaId:'gated-media',unlockState:'pending_unlock',profileAvatar:true,file:new File([bytes],'profile.webp',{type:'image/webp'}),prepared:{originalFileName:'camera.jpg',originalMimeType:'image/jpeg',originalSizeBytes:30,width:1,height:1,originalWidth:1,originalHeight:1,compressed:true}});
    db.close();adapter=connect();s=services(adapter);
    const pending=(await s.store.mediaUploads('p'))[0];expect(pending.input.unlockState).toBe('pending_unlock');expect(pending.input.profileAvatar).toBe(true);expect(new Uint8Array(await pending.file.arrayBuffer())).toEqual(bytes);
    owner='other';await s.store.markMediaUnlockState('gated-media','unlocked');expect(await s.store.mediaUploads('p')).toEqual([]);
    owner='owner';expect((await s.store.mediaUploads('p'))[0].input.unlockState).toBe('pending_unlock');await s.store.markMediaUnlockState('gated-media','unlocked');
    db.close();adapter=connect();s=services(adapter);expect((await s.store.mediaUploads('p'))[0].input.unlockState).toBe('unlocked');expect(new Uint8Array(await (await s.store.mediaUploads('p'))[0].file.arrayBuffer())).toEqual(bytes);
  });

  it('shows a newer pulled sheet after ACK while still preferring a pending local edit',async()=>{
    const adapter=connect(),s=services(adapter);
    await s.cache.put([entry('ENTITY','e',entity)]);
    await s.entities.patchData('p','e',{age:26});
    const pending=(await s.store.list('p'))[0];
    await s.store.markSynced(pending,{id:'e',updatedAt:'2026-01-01T00:00:00.123457+00:00'});
    expect((await s.entities.get('p','e')).data['age']).toBe(26);
    await s.cache.put([entry('ENTITY','e',{...entity,data:{age:30,unknown:{keep:['all']}},serverRevision:'2026-01-01T00:00:00.123458+00:00'})]);
    expect((await s.entities.get('p','e')).data['age']).toBe(30);
    await s.entities.patchData('p','e',{age:31});
    await s.cache.put([entry('ENTITY','e',{...entity,data:{age:32},serverRevision:'2026-01-01T00:00:00.123459+00:00'})]);
    expect((await s.entities.get('p','e')).data['age']).toBe(31);
  });
});
