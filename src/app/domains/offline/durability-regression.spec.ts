import {describe,it,expect,vi} from 'vitest';
import {OfflineStoreService} from './offline-store.service';
import type {OfflineRecord,OfflineQueueItem} from './offline.models';
function fixture(){
 const records=new Map<string,OfflineRecord>(),queue=new Map<string,OfflineQueueItem>();
 const p={getRecord:async(id:string)=>structuredClone(records.get(id)??null),listRecords:async()=>[...records.values()],putRecord:async(r:OfflineRecord)=>{records.set(r.localId,structuredClone(r));},putQueue:async(q:OfflineQueueItem)=>{queue.set(q.id,q);},removeQueue:async(id:string)=>{queue.delete(id);}};
 const store=Object.assign(Object.create(OfflineStoreService.prototype),{persistence:p,session:{user:()=>({id:'u'})}}) as OfflineStoreService;
 return{store,records,queue,p};
}
const draft:OfflineRecord={localId:'local',userId:'u',projectId:'p',remoteId:'d',kind:'CHAPTER',title:'Manuscrito',payload:{content:'UNO 🔥 e\u0301\r\n'},baseVersion:3,serverUpdatedAt:null,syncState:'PENDING',lastError:null,updatedAt:'2026-10-14T00:00:00Z'};
describe('P0 durability before optimization',()=>{
 it('startup retry cannot overwrite a conflict created after its discovery read',async()=>{
  const f=fixture();f.records.set('local',{...draft,syncState:'LOCAL'});
  f.p.listRecords=async()=>{
   const stale=structuredClone([...f.records.values()]);
   f.records.set('local',{...draft,syncState:'CONFLICT',updatedAt:'2026-10-14T00:01:00Z'});
   return stale;
  };
  await f.store.enqueueAllLocal('p');
  expect(f.records.get('local')?.syncState).toBe('CONFLICT');expect(f.queue.size).toBe(0);
 });
 it('a DELETE captures the known base and full recovery data without a prior pending save',async()=>{
  const f=fixture(),snapshot={content:'DELETE 🌌 e\u0301\r\n終  ',contentJson:{type:'doc'},metadata:{specialized:{keep:true}}};
  const r=await f.store.captureDelete({projectId:'p',remoteId:'d',kind:'CHAPTER',title:'Unique',baseVersion:7,snapshot});
  expect(r.baseVersion).toBe(7);expect(r.payload).toEqual({...snapshot,deleted:true,trashRecoveryCopyId:null});expect(f.queue.get(r.localId)?.operation).toBe('DELETE');
 });
 it('a pending DELETE preserves the older base and unacknowledged manuscript',async()=>{
  const f=fixture();f.records.set('local',draft);
  const r=await f.store.captureDelete({projectId:'p',remoteId:'d',kind:'CHAPTER',title:'Unique',baseVersion:9,snapshot:{content:'REMOTE OLD'}});
  expect(r.baseVersion).toBe(3);expect(r.payload['content']).toBe(draft.payload['content']);
  const recovery=[...f.records.values()].find(r=>r.remoteId===null&&r.syncState==='CONFLICT');
  expect(recovery?.payload['content']).toBe(draft.payload['content']);expect(recovery?.payload['recoverySourceDocumentId']).toBe('d');
  expect(f.queue.has(recovery!.localId)).toBe(false);
 });
 it('trash ACK followed by restore/save never destroys the only unacknowledged prose',async()=>{
  const f=fixture();f.records.set('local',{...draft,localRevision:'unique-pending'});
  const deleted=await f.store.captureDelete({projectId:'p',remoteId:'d',kind:'CHAPTER',title:'Unique',baseVersion:3});
  await f.store.markSynced(deleted,{id:'d',version:4});
  await f.store.captureDocumentSave({save:{projectId:'p',documentId:'d',expectedVersion:5,title:'Restored remote',summary:'',plainText:'REMOTE OLD TEXT',contentJson:{type:'doc'},metadata:{},status:'DRAFT',writingStatus:'DRAFT'},documentType:'CHAPTER',parentId:null,position:0,baseVersion:5});
  const recovered=[...f.records.values()].filter(r=>r.remoteId===null&&r.syncState==='CONFLICT');
  expect(recovered).toHaveLength(1);expect(recovered[0].payload['content']).toBe(draft.payload['content']);
  expect(f.queue.has(recovered[0].localId)).toBe(false);
 });
 it('retrying the same delete does not duplicate its local recovery copy',async()=>{
  const f=fixture();f.records.set('local',{...draft,localRevision:'revision-stable'});
  const input={projectId:'p',remoteId:'d',kind:'CHAPTER' as const,title:'Unique',baseVersion:3};
  await f.store.captureDelete(input);await f.store.captureDelete(input);
  expect([...f.records.values()].filter(r=>r.remoteId===null)).toHaveLength(1);
 });
 it('an unresolved conflict never becomes an automatically replayed DELETE',async()=>{
  const f=fixture();f.records.set('local',{...draft,syncState:'CONFLICT'});
  const r=await f.store.captureDelete({projectId:'p',remoteId:'d',kind:'CHAPTER',title:'Unique',baseVersion:9});
  expect(r.syncState).toBe('CONFLICT');expect(f.queue.size).toBe(0);expect(r.payload['content']).toBe(draft.payload['content']);
 });
 it('editing after an acknowledged trash and explicit restore does not replay the old deletion',async()=>{
  const f=fixture();f.records.set('local',{...draft,syncState:'SYNCED',payload:{...draft.payload,deleted:true}});
  const r=await f.store.captureDocumentSave({save:{projectId:'p',documentId:'d',expectedVersion:5,title:'Restored',summary:'',plainText:'RESTORED 🌌',contentJson:{type:'doc'},metadata:{},status:'DRAFT',writingStatus:'DRAFT'},documentType:'CHAPTER',parentId:null,position:0,baseVersion:5});
  expect(r.payload['deleted']).toBe(false);expect(r.baseVersion).toBe(5);expect(f.queue.get(r.localId)?.operation).toBe('UPSERT');
 });
 it('an old ACK cannot overwrite newer local text or remove its outbox',async()=>{
  const f=fixture(),latest={...draft,payload:{content:'DOS 🌌 e\u0301\r\n'},updatedAt:'2026-10-14T00:00:01Z'};
  f.records.set(draft.localId,latest);f.queue.set('local',{id:'local',localId:'local',projectId:'p',userId:'u',operation:'UPSERT',force:false,createdAt:latest.updatedAt});
  await f.store.markSynced(draft,{id:'d',version:4});
  expect(f.records.get('local')?.payload).toEqual(latest.payload);expect(f.queue.has('local')).toBe(true);expect(f.records.get('local')?.baseVersion).toBe(4);
 });
 it('a transient failure does not remove the retry operation',async()=>{
  const f=fixture();f.records.set('local',draft);f.queue.set('local',{id:'local',localId:'local',projectId:'p',userId:'u',operation:'UPSERT',force:false,createdAt:draft.updatedAt});
  await f.store.returnToLocal(draft,'HTTP 500');expect(f.queue.has('local')).toBe(true);expect(f.records.get('local')?.payload).toEqual(draft.payload);
 });
});
