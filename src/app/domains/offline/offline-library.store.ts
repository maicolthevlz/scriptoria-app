import { Injectable, Optional } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { AndroidSqliteOfflinePersistence } from './android-sqlite-offline.persistence';

import { LibraryEntry, LibraryKind, libraryKey } from './offline-library';

const DATABASE_NAME = 'scriptoria-library-v1';
const DATABASE_VERSION = 1;
const STORE = 'entries';

/**
 * Dónde vive la copia local de lectura.
 *
 * Web conserva su IndexedDB independiente. Android usa una tabla de la SQLite
 * existente, con transferencia aditiva desde la biblioteca anterior. Quitar
 * descargas solo limpia esa tabla; nunca toca borradores, outbox ni respaldos.
 */
@Injectable({ providedIn: 'root' })
export class OfflineLibraryStore {
  private database?: Promise<IDBDatabase>;
  private legacyTransfer?: Promise<void>;
  constructor(@Optional() private readonly sqlite?: AndroidSqliteOfflinePersistence) {}

  private async native(): Promise<AndroidSqliteOfflinePersistence | null> {
    if (Capacitor.getPlatform() !== 'android') return null;
    if (!this.sqlite) throw new Error('SQLite nativa no está disponible. No se confirma una descarga en memoria.');
    const sqlite = this.sqlite;
    this.legacyTransfer ??= (async () => {
      if (await sqlite.libraryMigrated()) return;
      const entries = globalThis.indexedDB ? await value_((await this.open()).transaction(STORE,'readonly').objectStore(STORE).getAll()) as LibraryEntry[] : [];
      // The previous store is retained; a failed transfer can be retried safely.
      await sqlite.putLibrary(entries,true);
    })().catch(error => { this.legacyTransfer = undefined; throw error; });
    await this.legacyTransfer;
    return sqlite;
  }

  async put(entries: readonly LibraryEntry[]): Promise<void> {
    if (!entries.length) return;
    const native = await this.native();
    if (native) return native.putLibrary(entries);
    const db = await this.open();
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const entry of entries){
      const deleted=await value_(store.get(libraryKey(entry.userId,'PROJECT_DELETION',entry.projectId)));
      if(!deleted)store.put(entry);
    }
    await done(transaction);
  }

  async get(userId: string, kind: LibraryKind, id: string): Promise<LibraryEntry | null> {
    const native = await this.native();
    if (native) return native.getLibrary(userId,kind,id);
    const db = await this.open();
    const store=db.transaction(STORE,'readonly').objectStore(STORE);
    const value = await value_(store.get(libraryKey(userId, kind, id))) as LibraryEntry | undefined;
    if(value&&kind!=='PROJECT_DELETION'&&await value_(store.get(libraryKey(userId,'PROJECT_DELETION',value.projectId))))return null;
    return value ?? null;
  }

  /** Todo lo descargado por esta cuenta. La clave lleva el usuario delante. */
  async listByUser(userId: string): Promise<LibraryEntry[]> {
    const native = await this.native();
    if (native) return native.listLibrary(userId);
    const db = await this.open();
    // Read keys first: Home/cache readers must not deserialize every large
    // recovery package merely to filter it out afterwards. No schema upgrade.
    const store=db.transaction(STORE,'readonly').objectStore(STORE);
    const all=await new Promise<LibraryEntry[]>((resolve,reject)=>{
      const entries:LibraryEntry[]=[];const keys=store.index('userId').openKeyCursor(IDBKeyRange.only(userId));
      keys.onerror=()=>reject(keys.error);
      keys.onsuccess=()=>{const cursor=keys.result;if(!cursor){resolve(entries);return;}
        if(String(cursor.primaryKey).startsWith(`${userId}:PROJECT_RECOVERY:`)){cursor.continue();return;}
        const row=store.get(cursor.primaryKey);row.onerror=()=>reject(row.error);row.onsuccess=()=>{if(row.result)entries.push(row.result as LibraryEntry);cursor.continue();};
      };
    });
    const deleted=new Set(all.filter(entry=>entry.kind==='PROJECT_DELETION').map(entry=>entry.projectId));
    return all.filter(entry=>entry.kind!=='PROJECT_DELETION'&&!deleted.has(entry.projectId));
  }

  /** Explicit backup screen only; regular library consumers never load binaries. */
  async listRecovery(userId:string):Promise<LibraryEntry[]>{
    const native=await this.native();if(native)return native.listLibrary(userId,true);
    const db=await this.open(),prefix=`${userId}:PROJECT_RECOVERY:`;
    const rows=await value_(db.transaction(STORE,'readonly').objectStore(STORE).getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'))) as LibraryEntry[];
    return rows.filter(row=>row.userId===userId&&row.kind==='PROJECT_RECOVERY');
  }

  /** Atomic cache fence only. Never opens or clears the durable draft database. */
  async markProjectDeleted(userId:string,projectId:string):Promise<void>{
    const native = await this.native();
    if (native) return native.putLibrary([{key:libraryKey(userId,'PROJECT_DELETION',projectId),userId,projectId,kind:'PROJECT_DELETION',id:projectId,payload:{deleted:true},cachedAt:new Date().toISOString()}]);
    const db=await this.open(),transaction=db.transaction(STORE,'readwrite'),store=transaction.objectStore(STORE);
    const entries=await value_(store.index('projectId').getAll(projectId)) as LibraryEntry[];
    for(const entry of entries)if(entry.userId===userId)store.delete(entry.key);
    store.put({key:libraryKey(userId,'PROJECT_DELETION',projectId),userId,projectId,kind:'PROJECT_DELETION',id:projectId,payload:{deleted:true},cachedAt:new Date().toISOString()} satisfies LibraryEntry);
    await done(transaction);
  }

  async removeProject(userId: string, projectId: string): Promise<void> {
    const native = await this.native();
    if (native) return native.removeLibrary(userId,projectId);
    const db = await this.open();
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    const entries = await value_(store.index('projectId').getAll(projectId)) as LibraryEntry[];
    // Se filtra por dueño incluso teniendo el proyecto: conocer un id ajeno no
    // puede bastar para borrarle la copia local a otra cuenta.
    for (const entry of entries.filter(item => item.userId === userId&&item.kind!=='PROJECT_DELETION')) store.delete(entry.key);
    await done(transaction);
  }

  async clearUser(userId: string): Promise<void> {
    const native = await this.native();
    if (native) return native.removeLibrary(userId);
    const db = await this.open();
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    const entries = await value_(store.index('userId').getAll(userId)) as LibraryEntry[];
    for (const entry of entries) store.delete(entry.key);
    await done(transaction);
  }

  private open(): Promise<IDBDatabase> {
    if (this.database) return this.database;

    this.database = new Promise<IDBDatabase>((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error('Este navegador no ofrece IndexedDB.'));
        return;
      }
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (db.objectStoreNames.contains(STORE)) return;
        const store = db.createObjectStore(STORE, { keyPath: 'key' });
        store.createIndex('userId', 'userId');
        store.createIndex('projectId', 'projectId');
      };
      request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); this.database = undefined; }; resolve(request.result); };
      request.onerror = () => reject(request.error ?? new Error('No se pudo abrir la biblioteca local.'));
    }).catch(error => { this.database = undefined; throw error; });

    return this.database;
  }
}

function value_<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB no respondió.'));
  });
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('No se pudo guardar la copia local.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('La escritura local fue cancelada.'));
  });
}
