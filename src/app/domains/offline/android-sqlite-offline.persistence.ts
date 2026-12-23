import { Injectable } from '@angular/core';
import type { SQLiteDBConnection } from '@capacitor-community/sqlite';
import { OfflinePersistence } from './offline-persistence';
import {
  OfflineMediaUpload,
  OfflineQueueItem,
  OfflineRecord,
  OfflineStoryCompilerSnapshot,
  OfflineSyncState,
  sameOfflineRevision,
  validOfflineRecord,
  concurrentDraftRecovery,
} from './offline.models';
import { normalizeStoryCompilerSnapshot } from '../story-compiler/story-compiler.snapshot';
import { LibraryEntry, LibraryKind, libraryKey } from './offline-library';

interface RecordRow { local_revision?:string|null; local_id: string; user_id: string | null; project_id: string; remote_id: string | null; kind: OfflineRecord['kind']; title: string; payload: string; base_version: number | null; server_updated_at: string | null; sync_state: OfflineSyncState; last_error: string | null; updated_at: string; }
interface QueueRow { id: string; local_id: string; user_id: string | null; project_id: string; operation: OfflineQueueItem['operation']; force: number; created_at: string; }
interface MediaUploadRow { id: string; user_id: string | null; project_id: string; input: string; file_base64: string; file_name: string; file_type: string; file_last_modified: number; created_at: string; last_error: string | null; }
interface StoryCompilerSnapshotRow { id: string; user_id: string; project_id: string; snapshot: string; cached_at: string; compiler_version: string; }

@Injectable({ providedIn: 'root' })
export class AndroidSqliteOfflinePersistence extends OfflinePersistence {
  private database?: Promise<SQLiteDBConnection>;
  private mutationTail:Promise<unknown>=Promise.resolve();

  async libraryMigrated(): Promise<boolean> {
    const db = await this.open();
    return Boolean((await db.query('SELECT id FROM offline_library_migrations WHERE id=?', ['indexeddb-v1'])).values?.length);
  }

  putLibrary(entries: readonly LibraryEntry[], legacyImport = false): Promise<void> {
    const operation = this.mutationTail.catch(() => {}).then(async () => {
      const db = await this.open();
      if (legacyImport && await this.libraryMigrated()) return;
      const statements: { statement: string; values?: unknown[] }[] = [];
      const fences = new Set(((await db.query("SELECT user_id,project_id FROM offline_library_entries WHERE kind='PROJECT_DELETION'")).values ?? [])
        .map(row => `${row['user_id']}:${row['project_id']}`));
      const ordered = [...entries].sort((a,b) => Number(b.kind === 'PROJECT_DELETION') - Number(a.kind === 'PROJECT_DELETION'));
      for (const entry of ordered) {
        if (!entry.userId || entry.key !== libraryKey(entry.userId, entry.kind, entry.id)) throw new Error('Identidad de biblioteca SQLite inválida.');
        const fence = `${entry.userId}:${entry.projectId}`;
        if (entry.kind === 'PROJECT_DELETION') {
          fences.add(fence);
          statements.push({ statement: 'DELETE FROM offline_library_entries WHERE user_id=? AND project_id=?', values: [entry.userId, entry.projectId] });
        } else if (fences.has(fence)) continue;
        statements.push({ statement: `INSERT INTO offline_library_entries(entry_key,user_id,project_id,kind,entry_json) VALUES(?,?,?,?,?) ON CONFLICT(entry_key) ${legacyImport ? 'DO NOTHING' : 'DO UPDATE SET entry_json=excluded.entry_json'}`,
          values: [entry.key,entry.userId,entry.projectId,entry.kind,JSON.stringify(entry)] });
      }
      if (legacyImport) statements.push({ statement: 'INSERT INTO offline_library_migrations(id) VALUES(?) ON CONFLICT(id) DO NOTHING', values: ['indexeddb-v1'] });
      if (statements.length) await db.executeTransaction(statements);
    });
    this.mutationTail = operation; return operation;
  }

  async getLibrary(userId: string, kind: LibraryKind, id: string): Promise<LibraryEntry | null> {
    const db = await this.open();
    const rows = (await db.query('SELECT entry_json FROM offline_library_entries WHERE entry_key=? AND user_id=?', [libraryKey(userId,kind,id),userId])).values ?? [];
    if (!rows.length) return null;
    const entry = this.libraryEntry(rows[0]['entry_json'],userId);
    if (kind !== 'PROJECT_DELETION' && (await db.query("SELECT entry_key FROM offline_library_entries WHERE user_id=? AND project_id=? AND kind='PROJECT_DELETION'", [userId,entry.projectId])).values?.length) return null;
    return entry;
  }

  async listLibrary(userId: string, recoveryOnly=false): Promise<LibraryEntry[]> {
    const db = await this.open();
    const entries = ((await db.query(`SELECT entry_json FROM offline_library_entries WHERE user_id=? AND kind${recoveryOnly?'=':'<>'}'PROJECT_RECOVERY'`,[userId])).values ?? []).map(row => this.libraryEntry(row['entry_json'],userId));
    const deleted = new Set(entries.filter(entry => entry.kind === 'PROJECT_DELETION').map(entry => entry.projectId));
    return entries.filter(entry => entry.kind !== 'PROJECT_DELETION' && !deleted.has(entry.projectId));
  }

  removeLibrary(userId: string, projectId?: string): Promise<void> {
    const operation = this.mutationTail.catch(() => {}).then(async () => {
      const db = await this.open();
      await db.executeTransaction([{ statement: projectId
        ? "DELETE FROM offline_library_entries WHERE user_id=? AND project_id=? AND kind<>'PROJECT_DELETION'"
        : 'DELETE FROM offline_library_entries WHERE user_id=?', values: projectId ? [userId,projectId] : [userId] }]);
    });
    this.mutationTail = operation; return operation;
  }

  private libraryEntry(raw: unknown, userId: string): LibraryEntry {
    const entry = JSON.parse(String(raw)) as LibraryEntry;
    if (entry.userId !== userId || entry.key !== libraryKey(userId,entry.kind,entry.id)) throw new Error('Biblioteca SQLite corrupta. Se conserva el original.');
    return entry;
  }
  override async findDocument(userId:string,documentId:string):Promise<OfflineRecord|null>{const db=await this.open(),r=await db.query("SELECT local_id FROM offline_records WHERE user_id=? AND remote_id=? AND kind IN ('CHAPTER','SCENE') ORDER BY updated_at DESC LIMIT 1",[userId,documentId]);const id=r.values?.[0]?.['local_id'];return typeof id==='string'?this.getRecord(id):null;}
  override commitRecord(record:OfflineRecord,queue:OfflineQueueItem|null|undefined,expected?:OfflineRecord|null):Promise<boolean>{
    const operation=(this.mutationTail??Promise.resolve()).catch(()=>{}).then(async()=>{
      const db=await this.open(),previous=await this.getRecord(record.localId);
      if(expected===null?previous!==null:expected!==undefined&&!sameOfflineRevision(previous,expected))return false;
      const statements:{statement:string;values?:unknown[]}[]=[];
      if(!validOfflineRecord(record))throw new Error('Copia SQLite corrupta: escritura rechazada.');
      const recovery=concurrentDraftRecovery(previous,record);
      if(recovery){
        record={...record,syncState:'CONFLICT',lastError:recovery.lastError};queue=null;
        statements.push({statement:'INSERT INTO offline_record_backups(local_id,record_json) VALUES(?,?) ON CONFLICT(local_id) DO UPDATE SET record_json=excluded.record_json',values:[recovery.localId,JSON.stringify(recovery)]});
        statements.push({statement:'INSERT INTO offline_records(local_id,user_id,project_id,remote_id,kind,title,payload,base_version,server_updated_at,sync_state,last_error,updated_at,local_revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(local_id) DO NOTHING',values:[recovery.localId,recovery.userId,recovery.projectId,recovery.remoteId,recovery.kind,recovery.title,JSON.stringify(recovery.payload),recovery.baseVersion,recovery.serverUpdatedAt,recovery.syncState,recovery.lastError,recovery.updatedAt,recovery.localRevision??null]});
      }
      statements.push({statement:'INSERT INTO offline_record_backups(local_id,record_json) VALUES(?,?) ON CONFLICT(local_id) DO UPDATE SET record_json=excluded.record_json',values:[record.localId,JSON.stringify(record)]});
      statements.push({statement:'INSERT INTO offline_records(local_id,user_id,project_id,remote_id,kind,title,payload,base_version,server_updated_at,sync_state,last_error,updated_at,local_revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(local_id) DO UPDATE SET user_id=excluded.user_id,project_id=excluded.project_id,remote_id=excluded.remote_id,kind=excluded.kind,title=excluded.title,payload=excluded.payload,base_version=excluded.base_version,server_updated_at=excluded.server_updated_at,sync_state=excluded.sync_state,last_error=excluded.last_error,updated_at=excluded.updated_at,local_revision=excluded.local_revision',values:[record.localId,record.userId,record.projectId,record.remoteId,record.kind,record.title,JSON.stringify(record.payload),record.baseVersion,record.serverUpdatedAt,record.syncState,record.lastError,record.updatedAt,record.localRevision??null]});
      if(queue===null)statements.push({statement:'DELETE FROM sync_queue WHERE id=?',values:[record.localId]});
      else if(queue)statements.push({statement:'INSERT INTO sync_queue(id,local_id,user_id,project_id,operation,force,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET operation=excluded.operation,force=excluded.force,created_at=excluded.created_at',values:[queue.id,queue.localId,queue.userId,queue.projectId,queue.operation,queue.force?1:0,queue.createdAt]});
      await db.executeTransaction(statements);return true;
    });this.mutationTail=operation;return operation;
  }
  override async listAllRecords(): Promise<OfflineRecord[]> { const db = await this.open(); const result = await db.query('SELECT * FROM offline_records ORDER BY updated_at DESC'); return this.mapRecords(result.values ?? []); }
  override async listRecords(projectId: string): Promise<OfflineRecord[]> { const db = await this.open(); const result = await db.query('SELECT * FROM offline_records WHERE project_id = ? ORDER BY updated_at DESC', [projectId]); return this.mapRecords(result.values ?? []); }
  override async getRecord(localId:string):Promise<OfflineRecord|null>{
    const db=await this.open(),result=await db.query('SELECT * FROM offline_records WHERE local_id=? LIMIT 1',[localId]);const row=result.values?.[0] as RecordRow|undefined;if(!row)return null;
    try{return this.mapRecord(row);}catch{
      const backup=await db.query('SELECT record_json FROM offline_record_backups WHERE local_id=?',[localId]);
      try{const value=JSON.parse(String(backup.values?.[0]?.['record_json']));if(!validOfflineRecord(value))throw new Error('Invalid backup');return {...value,syncState:'CONFLICT',lastError:'Copia SQLite dañada: respaldo recuperado. Exporta antes de sincronizar.'};}
      catch{throw new Error('Copia SQLite corrupta sin backup válido; datos originales conservados, no se enviará contenido vacío.');}
    }
  }
  override async putRecord(record:OfflineRecord):Promise<void>{await this.commitRecord(record,undefined);}
  override removeRecord(localId: string, expected?: OfflineRecord): Promise<void> {
    const operation=(this.mutationTail??Promise.resolve()).catch(()=>{}).then(async()=>{
      const db=await this.open();
      if(expected&&!sameOfflineRevision(await this.getRecord(localId),expected))throw new Error('El borrador cambió. Actualiza la comparación antes de descartarlo.');
      await db.executeTransaction([{statement:'DELETE FROM sync_queue WHERE local_id = ?',values:[localId]},
        {statement:'DELETE FROM offline_record_backups WHERE local_id = ?',values:[localId]},
        {statement:'DELETE FROM offline_records WHERE local_id = ?',values:[localId]}]);
    });this.mutationTail=operation;return operation;
  }
  override async listQueue(projectId: string): Promise<OfflineQueueItem[]> { const db = await this.open(); const result = await db.query('SELECT * FROM sync_queue WHERE project_id = ? ORDER BY created_at', [projectId]); return (result.values ?? []).map(value => { const row = value as QueueRow; return { id: row.id, localId: row.local_id, userId: row.user_id ?? null, projectId: row.project_id, operation: row.operation, force: Boolean(row.force), createdAt: row.created_at }; }); }
  override async putQueue(item: OfflineQueueItem): Promise<void> { const db = await this.open(); await db.run('INSERT INTO sync_queue(id,local_id,user_id,project_id,operation,force,created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,operation=excluded.operation,force=excluded.force,created_at=excluded.created_at', [item.id, item.localId, item.userId, item.projectId, item.operation, item.force ? 1 : 0, item.createdAt]); }
  override async removeQueue(id: string): Promise<void> { const db = await this.open(); await db.run('DELETE FROM sync_queue WHERE id = ?', [id]); }
  override async listAllMediaUploads(): Promise<OfflineMediaUpload[]> { const db = await this.open(); const result = await db.query('SELECT * FROM offline_media_uploads ORDER BY created_at'); return (result.values ?? []).map(value => this.mapMediaUpload(value as MediaUploadRow)); }
  override async listMediaUploads(projectId: string): Promise<OfflineMediaUpload[]> { const db = await this.open(); const result = await db.query('SELECT * FROM offline_media_uploads WHERE project_id = ? ORDER BY created_at', [projectId]); return (result.values ?? []).map(value => this.mapMediaUpload(value as MediaUploadRow)); }
  override async getMediaUpload(id: string): Promise<OfflineMediaUpload | null> { const db = await this.open(); const result = await db.query('SELECT * FROM offline_media_uploads WHERE id = ? LIMIT 1', [id]); const row = result.values?.[0] as MediaUploadRow | undefined; return row ? this.mapMediaUpload(row) : null; }
  override async putMediaUpload(upload: OfflineMediaUpload): Promise<void> {
    const db = await this.open();
    const fileBase64 = await blobToBase64(upload.file);
    await db.run(`INSERT INTO offline_media_uploads(id,user_id,project_id,input,file_base64,file_name,file_type,file_last_modified,created_at,last_error) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,project_id=excluded.project_id,input=excluded.input,file_base64=excluded.file_base64,file_name=excluded.file_name,file_type=excluded.file_type,file_last_modified=excluded.file_last_modified,last_error=excluded.last_error`, [upload.id, upload.userId, upload.projectId, JSON.stringify(upload.input), fileBase64, upload.fileName, upload.fileType, upload.fileLastModified, upload.createdAt, upload.lastError]);
  }
  override async removeMediaUpload(id: string): Promise<void> { const db = await this.open(); await db.run('DELETE FROM offline_media_uploads WHERE id = ?', [id]); }
  override async getStoryCompilerSnapshot(id: string): Promise<OfflineStoryCompilerSnapshot | null> {
    const db = await this.open();
    const result = await db.query('SELECT * FROM story_compiler_snapshots WHERE id = ? LIMIT 1', [id]);
    const row = result.values?.[0] as StoryCompilerSnapshotRow | undefined;
    return row ? this.mapStoryCompilerSnapshot(row) : null;
  }
  override async listStoryCompilerSnapshots(userId: string): Promise<OfflineStoryCompilerSnapshot[]> {
    const db = await this.open();
    const result = await db.query(
      'SELECT * FROM story_compiler_snapshots WHERE user_id = ? ORDER BY cached_at DESC',
      [userId],
    );
    return (result.values ?? [])
      .map(value => this.mapStoryCompilerSnapshot(value as StoryCompilerSnapshotRow))
      .filter((value): value is OfflineStoryCompilerSnapshot => value !== null);
  }
  override async putStoryCompilerSnapshot(snapshot: OfflineStoryCompilerSnapshot): Promise<void> {
    const db = await this.open();
    await db.run(
      'INSERT INTO story_compiler_snapshots(id,user_id,project_id,snapshot,cached_at,compiler_version) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot,cached_at=excluded.cached_at,compiler_version=excluded.compiler_version',
      [snapshot.id, snapshot.userId, snapshot.projectId, JSON.stringify(snapshot.snapshot), snapshot.cachedAt, snapshot.compilerVersion],
    );
  }
  override async removeStoryCompilerSnapshot(id: string): Promise<void> { const db = await this.open(); await db.run('DELETE FROM story_compiler_snapshots WHERE id = ?', [id]); }
  override async clearProject(projectId: string): Promise<void> { const db = await this.open(); await db.executeTransaction([{ statement: 'DELETE FROM sync_queue WHERE project_id = ?', values: [projectId] }, { statement: 'DELETE FROM offline_record_backups WHERE local_id IN (SELECT local_id FROM offline_records WHERE project_id = ?)', values: [projectId] }, { statement: 'DELETE FROM offline_records WHERE project_id = ?', values: [projectId] }, { statement: 'DELETE FROM offline_media_uploads WHERE project_id = ?', values: [projectId] }, { statement: 'DELETE FROM story_compiler_snapshots WHERE project_id = ?', values: [projectId] }]); }
  override async clearAll(): Promise<void> { const db = await this.open(); await db.executeTransaction([{ statement: 'DELETE FROM sync_queue' }, { statement: 'DELETE FROM offline_record_backups' }, { statement: 'DELETE FROM offline_records' }, { statement: 'DELETE FROM offline_media_uploads' }, { statement: 'DELETE FROM story_compiler_snapshots' }]); }

  private open(): Promise<SQLiteDBConnection> {
    if (!this.database) this.database = (async () => {
      const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
      const sqlite = new SQLiteConnection(CapacitorSQLite);
      await sqlite.checkConnectionsConsistency();
      const existing = await sqlite.isConnection('scriptoria_offline', false);
      const db = existing.result ? await sqlite.retrieveConnection('scriptoria_offline', false) : await sqlite.createConnection('scriptoria_offline', false, 'no-encryption', 1, false);
      if (!(await db.isDBOpen()).result) await db.open();
      // The native bridge wraps execute() in a transaction by default.
      // SQLite requires this connection setting outside any transaction.
      await db.execute('PRAGMA synchronous=FULL', false);
      await db.executeTransaction([
        { statement: 'CREATE TABLE IF NOT EXISTS offline_records(local_id TEXT PRIMARY KEY NOT NULL,user_id TEXT,project_id TEXT NOT NULL,remote_id TEXT,kind TEXT NOT NULL,title TEXT NOT NULL,payload TEXT NOT NULL,base_version INTEGER,server_updated_at TEXT,sync_state TEXT NOT NULL,last_error TEXT,updated_at TEXT NOT NULL)' },
        { statement: 'CREATE TABLE IF NOT EXISTS sync_queue(id TEXT PRIMARY KEY NOT NULL,local_id TEXT NOT NULL,user_id TEXT,project_id TEXT NOT NULL,operation TEXT NOT NULL,force INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL)' },
        { statement: 'CREATE TABLE IF NOT EXISTS offline_media_uploads(id TEXT PRIMARY KEY NOT NULL,user_id TEXT,project_id TEXT NOT NULL,input TEXT NOT NULL,file_base64 TEXT NOT NULL,file_name TEXT NOT NULL,file_type TEXT NOT NULL,file_last_modified INTEGER NOT NULL,created_at TEXT NOT NULL,last_error TEXT)' },
        { statement: 'CREATE TABLE IF NOT EXISTS story_compiler_snapshots(id TEXT PRIMARY KEY NOT NULL,user_id TEXT NOT NULL,project_id TEXT NOT NULL,snapshot TEXT NOT NULL,cached_at TEXT NOT NULL,compiler_version TEXT NOT NULL)' },
        { statement: 'CREATE TABLE IF NOT EXISTS offline_record_backups(local_id TEXT PRIMARY KEY NOT NULL,record_json TEXT NOT NULL)' },
        { statement: 'CREATE TABLE IF NOT EXISTS offline_library_entries(entry_key TEXT PRIMARY KEY NOT NULL,user_id TEXT NOT NULL,project_id TEXT NOT NULL,kind TEXT NOT NULL,entry_json TEXT NOT NULL)' },
        { statement: 'CREATE TABLE IF NOT EXISTS offline_library_migrations(id TEXT PRIMARY KEY NOT NULL)' },
        { statement: 'CREATE INDEX IF NOT EXISTS offline_library_owner_idx ON offline_library_entries(user_id,project_id)' },
        { statement: 'CREATE INDEX IF NOT EXISTS offline_records_project_idx ON offline_records(project_id,updated_at)' },
        { statement: 'CREATE INDEX IF NOT EXISTS sync_queue_project_idx ON sync_queue(project_id,created_at)' },
        { statement: 'CREATE INDEX IF NOT EXISTS offline_media_uploads_project_idx ON offline_media_uploads(project_id,created_at)' },
        { statement: 'CREATE INDEX IF NOT EXISTS story_compiler_snapshots_project_idx ON story_compiler_snapshots(project_id,cached_at)' },
      ]);

      // SEC-001: `CREATE TABLE IF NOT EXISTS` no altera una base ya creada, así
      // que en dispositivos que ya tenían borradores hay que añadir la columna
      // aparte, comprobando primero el esquema. Nunca se borra/recrea la base.
      for (const table of ['offline_records', 'sync_queue']) {
        const schema = await db.query(`PRAGMA table_info(${table})`);
        const hasUserId = (schema.values ?? []).some(value =>
          (value as { name?: unknown }).name === 'user_id');
        if (!hasUserId) await db.execute(`ALTER TABLE ${table} ADD COLUMN user_id TEXT`);
      }
      const recordSchema=await db.query('PRAGMA table_info(offline_records)');
      if(!(recordSchema.values??[]).some(value=>(value as {name?:string}).name==='local_revision'))await db.execute('ALTER TABLE offline_records ADD COLUMN local_revision TEXT');
      await db.execute('CREATE INDEX IF NOT EXISTS offline_records_document_idx ON offline_records(user_id,remote_id,updated_at)');
      return db;
    })().catch(error => {
      // A failed connection/additive upgrade must be retryable on this adapter.
      // Keep every table/row: the next open rechecks the partially upgraded schema.
      this.database = undefined;
      throw error;
    });
    return this.database;
  }
  private async mapRecords(rows:RecordRow[]):Promise<OfflineRecord[]>{
    return Promise.all(rows.map(async row=>{try{return this.mapRecord(row);}catch{const recovered=await this.getRecord(row.local_id);if(!recovered)throw new Error('Copia local corrupta no recuperable.');return recovered;}}));
  }
  private mapRecord(row: RecordRow): OfflineRecord { let payload: Record<string, unknown> = {}; try { payload = JSON.parse(row.payload) as Record<string, unknown>; } catch { throw new Error('Copia SQLite corrupta; datos originales conservados. Recupera un backup antes de sincronizar.'); } if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new Error('Copia SQLite corrupta; no se sincroniza.'); return { localRevision:row.local_revision??undefined, localId: row.local_id, userId: row.user_id ?? null, projectId: row.project_id, remoteId: row.remote_id, kind: row.kind, title: row.title, payload, baseVersion: row.base_version, serverUpdatedAt: row.server_updated_at, syncState: row.sync_state, lastError: row.last_error, updatedAt: row.updated_at }; }
  private mapMediaUpload(row: MediaUploadRow): OfflineMediaUpload {
    let input: OfflineMediaUpload['input'];
    try {
      input = JSON.parse(row.input) as OfflineMediaUpload['input'];
      if (!input || typeof input !== 'object' || input.projectId !== row.project_id) throw new Error('Invalid identity');
    } catch { throw new Error('Metadatos de imagen SQLite corruptos. Se conservan los bytes originales; no se sube un archivo sin contexto.'); }
    return { id: row.id, userId: row.user_id ?? null, projectId: row.project_id, input, file: base64ToBlob(row.file_base64, row.file_type), fileName: row.file_name, fileType: row.file_type, fileLastModified: row.file_last_modified, createdAt: row.created_at, lastError: row.last_error };
  }
  private mapStoryCompilerSnapshot(row: StoryCompilerSnapshotRow): OfflineStoryCompilerSnapshot | null {
    try {
      return {
        id: row.id,
        userId: row.user_id,
        projectId: row.project_id,
        snapshot: normalizeStoryCompilerSnapshot(JSON.parse(row.snapshot)),
        cachedAt: row.cached_at,
        compilerVersion: row.compiler_version,
      };
    } catch {
      return null;
    }
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(value: string, mimeType: string): Blob {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType });
}
