import { Injectable } from '@angular/core';
import { OfflinePersistence } from './offline-persistence';
import {
  OfflineMediaUpload,
  OfflineQueueItem,
  OfflineRecord,
  OfflineStoryCompilerSnapshot,
  sameOfflineRevision,validOfflineRecord,concurrentDraftRecovery,
} from './offline.models';

const DATABASE_NAME = 'scriptoria-offline-v1';
const DATABASE_VERSION = 5;

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error ?? new Error('IndexedDB no respondió.')); });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo guardar localmente.')); transaction.onabort = () => reject(transaction.error ?? new Error('La escritura local fue cancelada.')); });
}

@Injectable({ providedIn: 'root' })
export class IndexedDbOfflinePersistence extends OfflinePersistence {
  private database?: Promise<IDBDatabase>;
  override async findDocument(userId:string,documentId:string):Promise<OfflineRecord|null>{
    const db=await this.open(),rows=await requestValue(db.transaction('records','readonly').objectStore('records').index('remoteId').getAll(documentId)) as OfflineRecord[];
    const owned=rows.filter(r=>r.userId===userId&&(r.kind==='CHAPTER'||r.kind==='SCENE')).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));return owned[0]?this.getRecord(owned[0].localId):null;
  }

  override async listAllRecords(): Promise<OfflineRecord[]> {
    const db = await this.open();
    const items = await requestValue(db.transaction('records', 'readonly').objectStore('records').getAll()) as OfflineRecord[];
    const valid=await Promise.all(items.map(item=>validOfflineRecord(item)?item:this.getRecord((item as OfflineRecord).localId)));
    return valid.filter((item):item is OfflineRecord=>!!item).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  }
  override async listRecords(projectId: string): Promise<OfflineRecord[]> {
    const db = await this.open(); const transaction = db.transaction('records', 'readonly');
    const items = await requestValue(transaction.objectStore('records').index('projectId').getAll(projectId)) as OfflineRecord[];
    const valid=await Promise.all(items.map(item=>validOfflineRecord(item)?item:this.getRecord((item as OfflineRecord).localId)));
    return valid.filter((item):item is OfflineRecord=>!!item).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  }
  override async getRecord(localId: string): Promise<OfflineRecord | null> {
    const db=await this.open(),tx=db.transaction(['records','recordBackups'],'readonly');
    const value=await requestValue(tx.objectStore('records').get(localId));
    if(value===undefined)return null;if(validOfflineRecord(value))return value;
    const backup=await requestValue(tx.objectStore('recordBackups').get(localId));
    if(validOfflineRecord(backup))return {...backup,syncState:'CONFLICT',lastError:'La copia actual está dañada. Respaldo local recuperado; revisa antes de sincronizar.'};
    throw new Error('Copia local corrupta; no se ha eliminado. Recupera una revisión o un backup.');
  }
  override async putRecord(record: OfflineRecord): Promise<void> {await this.commitRecord(record,undefined);}
  override async commitRecord(record:OfflineRecord,queue:OfflineQueueItem|null|undefined,expected?:OfflineRecord|null):Promise<boolean>{
    const db=await this.open(),tx=db.transaction(['records','queue','recordBackups'],'readwrite',{durability:'strict'}),done=transactionDone(tx);
    const records=tx.objectStore('records'),previous=await requestValue(records.get(record.localId)) as OfflineRecord|undefined;
    if(expected===null?!!previous:expected!==undefined&&!sameOfflineRevision(previous??null,expected)){await done;return false;}
    if(!validOfflineRecord(record))throw new Error('Copia local corrupta: escritura rechazada, versiones previas conservadas.');
    const recovery=concurrentDraftRecovery(previous??null,record);
    if(recovery){
      records.put(recovery);tx.objectStore('recordBackups').put(recovery);
      record={...record,syncState:'CONFLICT',lastError:recovery.lastError};
      queue=null; // Both sides need review, not an automatically rebased upload.
    }
    tx.objectStore('recordBackups').put(record);
    records.put(record);
    if(queue===null)tx.objectStore('queue').delete(record.localId);else if(queue)tx.objectStore('queue').put(queue);
    await done;return true;
  }
  override async removeRecord(localId: string, expected?: OfflineRecord): Promise<void> {
    const db=await this.open(),transaction=db.transaction(['records','queue','recordBackups'],'readwrite',{durability:'strict'}),done=transactionDone(transaction);
    if(expected&&!sameOfflineRevision((await requestValue(transaction.objectStore('records').get(localId)))??null,expected)){
      await done;throw new Error('El borrador cambió en otra pestaña. Actualiza la comparación antes de descartarlo.');
    }
    transaction.objectStore('records').delete(localId);transaction.objectStore('recordBackups').delete(localId);
    const keys=await requestValue(transaction.objectStore('queue').index('localId').getAllKeys(localId));
    for(const key of keys)transaction.objectStore('queue').delete(key);
    await done;
  }
  override async listQueue(projectId: string): Promise<OfflineQueueItem[]> { const db = await this.open(); const items = await requestValue(db.transaction('queue', 'readonly').objectStore('queue').index('projectId').getAll(projectId)) as OfflineQueueItem[]; return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }
  override async putQueue(item: OfflineQueueItem): Promise<void> { const db = await this.open(); const transaction = db.transaction('queue', 'readwrite'); transaction.objectStore('queue').put(item); await transactionDone(transaction); }
  override async removeQueue(id: string): Promise<void> { const db = await this.open(); const transaction = db.transaction('queue', 'readwrite'); transaction.objectStore('queue').delete(id); await transactionDone(transaction); }
  override async listAllMediaUploads(): Promise<OfflineMediaUpload[]> {
    const db = await this.open();
    const items = await requestValue(db.transaction('mediaUploads', 'readonly').objectStore('mediaUploads').getAll()) as OfflineMediaUpload[];
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  override async listMediaUploads(projectId: string): Promise<OfflineMediaUpload[]> {
    const db = await this.open();
    const transaction = db.transaction('mediaUploads', 'readonly');
    const items = await requestValue(transaction.objectStore('mediaUploads').index('projectId').getAll(projectId)) as OfflineMediaUpload[];
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  override async getMediaUpload(id: string): Promise<OfflineMediaUpload | null> {
    const db = await this.open();
    const value = await requestValue(db.transaction('mediaUploads', 'readonly').objectStore('mediaUploads').get(id)) as OfflineMediaUpload | undefined;
    return value ?? null;
  }
  override async putMediaUpload(upload: OfflineMediaUpload): Promise<void> {
    const db = await this.open();
    const transaction = db.transaction('mediaUploads', 'readwrite');
    transaction.objectStore('mediaUploads').put(upload);
    await transactionDone(transaction);
  }
  override async removeMediaUpload(id: string): Promise<void> {
    const db = await this.open();
    const transaction = db.transaction('mediaUploads', 'readwrite');
    transaction.objectStore('mediaUploads').delete(id);
    await transactionDone(transaction);
  }
  override async getStoryCompilerSnapshot(id: string): Promise<OfflineStoryCompilerSnapshot | null> {
    const db = await this.open();
    const value = await requestValue(
      db.transaction('storyCompilerSnapshots', 'readonly').objectStore('storyCompilerSnapshots').get(id),
    ) as OfflineStoryCompilerSnapshot | undefined;
    return value ?? null;
  }
  override async listStoryCompilerSnapshots(userId: string): Promise<OfflineStoryCompilerSnapshot[]> {
    const db = await this.open();
    const transaction = db.transaction('storyCompilerSnapshots', 'readonly');
    return requestValue(
      transaction.objectStore('storyCompilerSnapshots').index('userId').getAll(userId),
    ) as Promise<OfflineStoryCompilerSnapshot[]>;
  }
  override async putStoryCompilerSnapshot(snapshot: OfflineStoryCompilerSnapshot): Promise<void> {
    const db = await this.open();
    const transaction = db.transaction('storyCompilerSnapshots', 'readwrite');
    transaction.objectStore('storyCompilerSnapshots').put(snapshot);
    await transactionDone(transaction);
  }
  override async removeStoryCompilerSnapshot(id: string): Promise<void> {
    const db = await this.open();
    const transaction = db.transaction('storyCompilerSnapshots', 'readwrite');
    transaction.objectStore('storyCompilerSnapshots').delete(id);
    await transactionDone(transaction);
  }
  override async clearProject(projectId: string): Promise<void> {
    const db = await this.open();
    const transaction = db.transaction(['records', 'queue', 'mediaUploads', 'storyCompilerSnapshots','recordBackups'], 'readwrite');
    const records = transaction.objectStore('records');
    const queue = transaction.objectStore('queue');
    const mediaUploads = transaction.objectStore('mediaUploads');
    const storyCompilerSnapshots = transaction.objectStore('storyCompilerSnapshots');
    for (const key of await requestValue(records.index('projectId').getAllKeys(projectId))) {
      transaction.objectStore('recordBackups').delete(key);
      records.delete(key);
    }
    for (const key of await requestValue(queue.index('projectId').getAllKeys(projectId))) queue.delete(key);
    for (const key of await requestValue(mediaUploads.index('projectId').getAllKeys(projectId))) mediaUploads.delete(key);
    for (const key of await requestValue(storyCompilerSnapshots.index('projectId').getAllKeys(projectId))) storyCompilerSnapshots.delete(key);
    await transactionDone(transaction);
  }
  override async clearAll(): Promise<void> {
    const db = await this.open();
    const transaction = db.transaction(['records', 'queue', 'mediaUploads', 'storyCompilerSnapshots','recordBackups'], 'readwrite');
    transaction.objectStore('recordBackups').clear();
    transaction.objectStore('records').clear();
    transaction.objectStore('queue').clear();
    transaction.objectStore('mediaUploads').clear();
    transaction.objectStore('storyCompilerSnapshots').clear();
    await transactionDone(transaction);
  }

  private open(): Promise<IDBDatabase> {
    if (!this.database) this.database = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) { reject(new Error('Este navegador no ofrece IndexedDB.')); return; }
      let blocked=false;
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onblocked=()=>{blocked=true;this.database=undefined;reject(new Error('La actualización local está bloqueada por otra pestaña. Conserva/exporta lo escrito y cierra las otras pestañas; no borres la base local.'));};
      request.onupgradeneeded = () => {
        const db = request.result;
        if(!db.objectStoreNames.contains('recordBackups'))db.createObjectStore('recordBackups',{keyPath:'localId'});
        if (!db.objectStoreNames.contains('records')) { const store = db.createObjectStore('records', { keyPath: 'localId' }); store.createIndex('projectId', 'projectId'); store.createIndex('syncState', 'syncState'); }
        const records=request.transaction!.objectStore('records');if(!records.indexNames.contains('remoteId'))records.createIndex('remoteId','remoteId');
        if (!db.objectStoreNames.contains('queue')) { const store = db.createObjectStore('queue', { keyPath: 'id' }); store.createIndex('projectId', 'projectId'); store.createIndex('localId', 'localId'); }
        if (!db.objectStoreNames.contains('mediaUploads')) { const store = db.createObjectStore('mediaUploads', { keyPath: 'id' }); store.createIndex('projectId', 'projectId'); }
        if (!db.objectStoreNames.contains('storyCompilerSnapshots')) { const store = db.createObjectStore('storyCompilerSnapshots', { keyPath: 'id' }); store.createIndex('projectId', 'projectId'); store.createIndex('userId', 'userId'); }
      };
      request.onsuccess = () => {if(blocked){request.result.close();return;}request.result.onversionchange=()=>{request.result.close();this.database=undefined;};resolve(request.result);}; request.onerror = () => {this.database=undefined;reject(request.error ?? new Error('No se pudo abrir IndexedDB.'));};
    });
    return this.database;
  }
}
