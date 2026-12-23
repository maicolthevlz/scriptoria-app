import { Injectable, inject, signal } from '@angular/core';
import { Project, ProjectModule } from '../../shared/models';
import type { WorkspaceTarget } from './workspace-mutation';
import { Capacitor } from '@capacitor/core';
import { SessionService } from '../../core/services';
import { AndroidSqliteOfflinePersistence } from './android-sqlite-offline.persistence';
import { IndexedDbOfflinePersistence } from './indexeddb-offline.persistence';
import { OfflinePersistence } from './offline-persistence';
import { MAX_MEDIA_FILE_BYTES, UploadMediaInput } from '../media/media.models';
import {
  OfflineDraftInput,
  OfflineKind,
  OfflineMediaUpload,
  OfflineQueueItem,
  OfflineRecord,
  OfflineStoryCompilerSnapshot,
  belongsToUser,
  createOfflineRecord,
  offlineStoryCompilerSnapshotId,
  ownedBy,
  sameOfflineRevision,
} from './offline.models';
import { STORY_COMPILER_VERSION } from '../story-compiler/story-compiler.models';
import { StoryCompilerSnapshot } from '../story-compiler/story-compiler.snapshot';
import { sanitizeStoryCompilerSnapshotForOfflineCache } from '../story-compiler/story-compiler.offline';
import { DocumentType, SaveDocumentInput } from '../documents/document.models';

/**
 * Puerta única al almacén local.
 *
 * SEC-001: el almacén vive en el DISPOSITIVO y sobrevive al cierre de sesión.
 * Antes no guardaba a quién pertenecía cada borrador, así que quien iniciara
 * sesión después en el mismo teléfono veía el manuscrito sin subir del
 * anterior.
 *
 * La corrección NO es borrar al salir: eso destruiría trabajo que todavía no
 * está en el servidor, y no perder el manuscrito es la promesa central del
 * producto. Cada registro lleva su dueño y toda lectura se filtra por la
 * sesión actual, de modo que los borradores de cada cuenta la esperan intactos
 * y siguen siendo invisibles para las demás.
 *
 * Todos los consumidores pasan por aquí, así que este es el sitio de la
 * barrera: filtrar en cada llamante sería confiar en que nadie añada uno nuevo
 * y se olvide.
 */
/** El parche ya acumulado de un registro de ficha, si lo hay. */
function readPatch(record: OfflineRecord | undefined): Record<string, unknown> {
  if (record?.syncState === 'SYNCED') return {};
  const patch = record?.payload['patch'];
  return typeof patch === 'object' && patch !== null && !Array.isArray(patch)
    ? patch as Record<string, unknown>
    : {};
}

@Injectable({ providedIn: 'root' })
export class OfflineStoreService {
  readonly workspaceWrites = signal(0);

  /** Existing atomic record/backup/outbox transaction; no second queue. */
  async captureWorkspace(input:{ownerId:string;projectId:string;target:WorkspaceTarget;snapshot:Project|ProjectModule;mutation:Record<string,unknown>;configPatch?:Record<string,unknown>}):Promise<OfflineRecord>{
    const {object,workspaceConflict,workspaceSnapshot}=await import('./workspace-mutation');
    const owner=this.currentUserId();
    if(!owner||owner!==input.ownerId)throw new Error('La cuenta cambió antes de guardar la configuración local.');
    const localId=`workspace:${owner}:${input.projectId}:${input.target}:${input.snapshot.id}`;
    for(let attempt=0;attempt<8;attempt++){
      const previous=await this.get(localId);
      if(this.currentUserId()!==owner)throw new Error('La cuenta cambió antes de guardar.');
      if(previous&&previous.syncState!=='SYNCED'&&previous.localRevision!==input.snapshot.localRevision)throw workspaceConflict('Otro editor cambió estos ajustes. Tu formulario se conserva; vuelve a comparar antes de guardar.');
      const pending=previous&&previous.syncState!=='SYNCED';
      const mutation={...(pending?object(previous.payload['mutation']):{}),...input.mutation};
      const configPatch={...(pending?object(previous.payload['configPatch']):{}),...input.configPatch};
      const record:OfflineRecord={localId,userId:owner,projectId:input.projectId,remoteId:input.snapshot.id,kind:'WORKSPACE',
        title:input.target==='PROJECT'?(input.snapshot as Project).title:(input.snapshot as ProjectModule).name,
        payload:{target:input.target,mutation,configPatch,snapshot:workspaceSnapshot(input.snapshot,input.target,mutation,configPatch)},
        baseVersion:null,serverUpdatedAt:previous&&(pending||previous.localRevision===input.snapshot.localRevision)?previous.serverUpdatedAt:input.snapshot.revisionToken??new Date(input.snapshot.updatedAt).toISOString(),
        syncState:previous?.syncState==='CONFLICT'?'CONFLICT':'PENDING',lastError:previous?.syncState==='CONFLICT'?previous.lastError:null,
        updatedAt:new Date().toISOString(),localRevision:crypto.randomUUID()};
      if(await this.commit(record,record.syncState==='CONFLICT'?null:this.queueItem(record),previous)){
        this.workspaceWrites.update(value=>value+1);return record;
      }
    }
    throw workspaceConflict();
  }
  /** One identity per live writer, not per account or persisted session. */
  private readonly localWriterId = crypto.randomUUID();
  private saveLocks?:Map<string,Promise<OfflineRecord>>;
  /** Compatibility for older test adapters; production adapters implement one transaction. */
  private async commit(record:OfflineRecord,queue:OfflineQueueItem|null|undefined,expected?:OfflineRecord|null):Promise<boolean>{
    this.assertOwned(record);
    if(this.persistence.commitRecord)return this.persistence.commitRecord(record,queue,expected);
    const previous=expected!==undefined?await this.persistence.getRecord(record.localId):null;
    if(expected===null?previous!==null:expected!==undefined&&!sameOfflineRevision(previous,expected))return false;
    await this.persistence.putRecord(record);
    if(queue===null)await this.persistence.removeQueue(record.localId);else if(queue)await this.persistence.putQueue(queue);
    return true;
  }
  private queueItem(record:OfflineRecord,force=false):OfflineQueueItem{return {id:record.localId,localId:record.localId,userId:record.userId,projectId:record.projectId,operation:record.payload['deleted']===true?'DELETE':'UPSERT',force,createdAt:record.updatedAt};}
  private readonly persistence: OfflinePersistence;
  private readonly session = inject(SessionService);

  constructor(indexedDb: IndexedDbOfflinePersistence, androidSqlite: AndroidSqliteOfflinePersistence) {
    this.persistence = Capacitor.getPlatform() === 'android' ? androidSqlite : indexedDb;
  }

  private currentUserId(): string | null {
    return this.session.user()?.id ?? null;
  }

  async listAll(): Promise<OfflineRecord[]> {
    return ownedBy(await this.persistence.listAllRecords(), this.currentUserId());
  }

  async getStoryCompilerSnapshot(projectId: string): Promise<OfflineStoryCompilerSnapshot | null> {
    const userId = this.currentUserId();
    if (!userId) return null;
    const cached = await this.persistence.getStoryCompilerSnapshot(
      offlineStoryCompilerSnapshotId(userId, projectId),
    );
    return cached?.userId === userId && cached.projectId === projectId ? cached : null;
  }

  async putStoryCompilerSnapshot(projectId: string, snapshot: StoryCompilerSnapshot): Promise<void> {
    const userId = this.currentUserId();
    if (!userId) return;
    await this.persistence.putStoryCompilerSnapshot({
      id: offlineStoryCompilerSnapshotId(userId, projectId),
      userId,
      projectId,
      snapshot: sanitizeStoryCompilerSnapshotForOfflineCache(snapshot),
      cachedAt: new Date().toISOString(),
      compilerVersion: STORY_COMPILER_VERSION,
    });
  }

  async removeStoryCompilerSnapshot(projectId: string): Promise<void> {
    const userId = this.currentUserId();
    if (!userId) return;
    await this.persistence.removeStoryCompilerSnapshot(
      offlineStoryCompilerSnapshotId(userId, projectId),
    );
  }

  async list(projectId: string): Promise<OfflineRecord[]> {
    return ownedBy(await this.persistence.listRecords(projectId), this.currentUserId());
  }

  async create(input: Omit<OfflineDraftInput, 'userId'>): Promise<OfflineRecord> {
    const userId = this.currentUserId();
    if (!userId) throw new Error('Inicia sesión para guardar borradores sin conexión.');
    const record = createOfflineRecord({ ...input, userId });
    await this.persistence.putRecord(record);
    return record;
  }

  async update(record: OfflineRecord, changes: { title: string; content: string }): Promise<OfflineRecord> {
    this.assertOwned(record);
    const next: OfflineRecord = {
      ...record,
      title: changes.title.trim(),
      payload: { ...record.payload, content: changes.content },
      syncState: record.syncState === 'CONFLICT' ? 'CONFLICT' : 'LOCAL',
      lastError: record.syncState === 'CONFLICT' ? record.lastError : null,
      updatedAt: new Date().toISOString(),
    };
    await this.persistence.putRecord(next);
    return next;
  }

  async enqueue(record: OfflineRecord, force = false, resolutionBase?: string | number): Promise<OfflineRecord> {
    this.assertOwned(record);
    const next: OfflineRecord = {
      ...record, syncState: 'PENDING', lastError: null, updatedAt: new Date().toISOString(),
      payload: resolutionBase === undefined ? record.payload : { ...record.payload, resolutionBase },
    };
    const queue: OfflineQueueItem = {
      id: record.localId,
      localId: record.localId,
      userId: record.userId,
      projectId: record.projectId,
      operation: 'UPSERT',
      force,
      createdAt: new Date().toISOString(),
    };
    if(!await this.commit(next,queue,force?record:undefined))throw new Error('El borrador cambió. Actualiza la comparación antes de resolver el conflicto.');
    return next;
  }

  /**
   * Guarda en el dispositivo un guardado del editor que no pudo salir.
   *
   * Reutiliza el registro del mismo documento si ya existe uno: escribir diez
   * minutos sin red tiene que dejar **un** documento en la cola, no diez
   * copias del mismo capítulo peleándose por subir.
   *
   * Conserva `contentJson` tal cual. Los borradores offline antiguos guardaban
   * texto plano y al sincronizar se reconstruían como párrafos sueltos; hacer
   * eso con un capítulo de verdad perdería escenas, marcas y enlaces por el
   * camino.
   */
  captureDocumentSave(input:{save:SaveDocumentInput;documentType:DocumentType;parentId:string|null;position:number;baseVersion:number|null}):Promise<OfflineRecord>{
    const snapshot=structuredClone(input),owner=this.currentUserId(),key=`${owner}:${input.save.projectId}:${input.save.documentId}`;
    this.saveLocks??=new Map();const previous=this.saveLocks.get(key);
    const operation=(previous??Promise.resolve()).catch(()=>{}).then(()=>{
      if(owner!==this.currentUserId())throw new Error('La cuenta cambió antes de persistir el borrador.');
      return this.captureDocumentSaveLocked(snapshot);
    });this.saveLocks.set(key,operation);void operation.finally(()=>{if(this.saveLocks?.get(key)===operation)this.saveLocks.delete(key);}).catch(()=>{});return operation;
  }
  private async captureDocumentSaveLocked(input: {
    save: SaveDocumentInput;
    documentType: DocumentType;
    parentId: string | null;
    position: number;
    baseVersion: number | null;
  }): Promise<OfflineRecord> {
    const userId = this.currentUserId();
    if (!userId) throw new Error('Inicia sesión para guardar sin conexión.');

    const existing = this.persistence.findDocument?await this.persistence.findDocument(userId,input.save.documentId):(await this.list(input.save.projectId)).find(
      record => record.remoteId === input.save.documentId
        && (record.kind === 'CHAPTER' || record.kind === 'SCENE'),
    );

    const record: OfflineRecord = {
      localId: existing?.localId ?? crypto.randomUUID(),
      localRevision:crypto.randomUUID(),
      userId,
      projectId: input.save.projectId,
      remoteId: input.save.documentId,
      kind: input.documentType === 'SCENE' ? 'SCENE' : 'CHAPTER',
      title: input.save.title,
      payload: {
        ...existing?.payload,
        localWriterId: this.localWriterId,
        observedLocalRevision: input.save.observedLocalRevision ?? null,
        documentType: input.documentType,
        // A fresh save after an explicit restore is not the old DELETE intent.
        deleted: false,
        trashRecoveryCopyId: null,
        parentId: input.parentId,
        position: input.position,
        content: input.save.plainText,
        contentJson: input.save.contentJson,
        summary: input.save.summary,
        status: input.save.status,
        writingStatus: input.save.writingStatus,
        metadata: input.save.metadata,
      },
      /*
       * La versión base es la del primer intento fallido, no la del último: es
       * contra esa contra la que hay que detectar el conflicto al volver.
       *
       * Se comprueba si **existe el registro**, no si su versión es nula: un
       * nulo guardado significa «el servidor no conoce este capítulo todavía»
       * y es justo lo que distingue crear de actualizar. Con `??` ese nulo se
       * perdía en cuanto el escritor guardaba, y el capítulo nacido sin red se
       * pasaba la vida intentando actualizar algo que no existe.
       */
      baseVersion: existing ? (existing.syncState==='SYNCED'?Math.max(existing.baseVersion??0,input.baseVersion??0):existing.baseVersion) : input.baseVersion,
      serverUpdatedAt: existing?.serverUpdatedAt ?? null,
      syncState: existing?.syncState==='CONFLICT'
        || (existing?.syncState==='SYNCED' && existing.payload['localWriterId'] !== this.localWriterId
          && input.baseVersion !== null && (existing.baseVersion ?? 0) > input.baseVersion)
        ? 'CONFLICT':'PENDING',
      lastError: null,
      updatedAt: new Date().toISOString(),
    };

    await this.commit(record,record.syncState==='CONFLICT'?null:this.queueItem(record));
    const committed = await this.persistence.getRecord(record.localId);
    if (!committed) throw new Error('No se pudo comprobar el borrador confirmado en almacenamiento local.');
    if (committed.localRevision !== record.localRevision) {
      throw {code:'PT409',message:'Otra sesión avanzó el borrador local; vuelve a abrir la revisión actual antes de editar.'};
    }
    // The persistence transaction can promote a concurrent write to CONFLICT.
    // Report its actual committed state, never the optimistic PENDING input.
    return committed;
  }

  /**
   * Conservar las dos: la copia local deja de apuntar al documento del
   * servidor y se convierte en uno nuevo.
   *
   * No hace falta nada más. Al soltar `remoteId`, la sincronización que ya
   * existe lo trata como un documento sin subir y lo **crea**, dejando intacto
   * el del servidor. Es la salida que nadie lamenta: quien no sabe cuál elegir
   * se queda con las dos y decide leyendo, no adivinando.
   */
  async detachAsCopy(record: OfflineRecord): Promise<OfflineRecord> {
    this.assertOwned(record);
    if(record.kind==='WORKSPACE')throw new Error('Exporta los ajustes antes de elegir una versión; no se duplica la obra desde un conflicto de configuración.');
    const next: OfflineRecord = {
      ...record,
      localId:crypto.randomUUID(),localRevision:crypto.randomUUID(),remoteId:crypto.randomUUID(),
      baseVersion: null,
      serverUpdatedAt: null,
      title: `${record.title} (copia sin conexión)`,
      syncState: 'LOCAL',
      lastError: null,
      updatedAt: new Date().toISOString(),
    };
    next.payload = { ...next.payload, deleted: false };
    if (record.kind === 'IDEA') next.remoteId = null;
    if (record.kind === 'ENTITY_SHEET') {
      const snapshot = record.payload['snapshot'] as Record<string,unknown> | undefined;
      next.payload = { ...next.payload, isNew: true,
        patch: { ...(snapshot ? { entityTypeId:snapshot['entityTypeId'], typeKey:snapshot['typeKey'],
          name:next.title, aliases:snapshot['aliases'], isFavorite:snapshot['isFavorite'], subtitle:snapshot['subtitle'], summary:snapshot['summary'], data:snapshot['data'], coverMediaId:snapshot['coverMediaId'] } : readPatch(record)), name:next.title },
        snapshot: snapshot ? { ...snapshot, id:next.remoteId,name:next.title,serverRevision:undefined } : undefined };
    }
    const queued = await this.enqueue(next);
    // Retire the conflicting original only after its separate copy is durable.
    await this.remove(record.localId,record);
    return queued;
  }

  /**
   * El registro pendiente de un documento, si lo hay.
   *
   * Es la consulta que sostiene el modelo local-first: quien va a leer un
   * capítulo pregunta primero si hay algo sin subir, y si lo hay, eso es lo
   * que se enseña.
   */
  async pendingForDocument(documentId: string): Promise<OfflineRecord | null> {
    const userId = this.currentUserId();
    if (!userId) return null;
    const copy=await this.copyForDocument(documentId);
    return copy&&copy.syncState!=='SYNCED'?copy:null;
  }
  async copyForDocument(documentId:string):Promise<OfflineRecord|null>{const owner=this.currentUserId();if(!owner)return null;const record=this.persistence.findDocument?await this.persistence.findDocument(owner,documentId):(await this.listAll()).find(r=>r.remoteId===documentId&&(r.kind==='CHAPTER'||r.kind==='SCENE'))??null;return owner===this.currentUserId()?record:null;}

  /** Todos los pendientes de una obra. Para mezclarlos en el índice. */
  async pendingInProject(projectId: string): Promise<OfflineRecord[]> {
    return (await this.list(projectId)).filter(record => record.syncState !== 'SYNCED');
  }

  /**
   * Un capítulo nacido en este dispositivo.
   *
   * Lleva su id definitivo desde el principio —lo generó el cliente— así que
   * `remoteId` está puesto aunque el servidor todavía no sepa que existe.
   * `baseVersion` en nulo es lo que distingue «hay que crearlo» de «hay que
   * actualizarlo».
   */
  async captureDocumentCreate(input: {
    documentId: string;
    projectId: string;
    documentType: DocumentType;
    title: string;
    summary: string;
    parentId: string | null;
    position: number;
    metadata: Record<string, unknown>;
  }): Promise<OfflineRecord> {
    const userId = this.currentUserId();
    if (!userId) throw new Error('Inicia sesión para crear sin conexión.');

    const record: OfflineRecord = {
      localId: crypto.randomUUID(),
      userId,
      projectId: input.projectId,
      remoteId: input.documentId,
      kind: input.documentType === 'SCENE' ? 'SCENE' : 'CHAPTER',
      title: input.title,
      payload: {
        documentType: input.documentType,
        content: '',
        contentJson: { type: 'doc', content: [{ type: 'paragraph' }] },
        summary: input.summary,
        status: 'DRAFT',
        writingStatus: 'DRAFT',
        parentId: input.parentId,
        position: input.position,
        metadata: input.metadata,
      },
      baseVersion: null,
      serverUpdatedAt: null,
      syncState: 'LOCAL',
      lastError: null,
      updatedAt: new Date().toISOString(),
    };

    return this.enqueue(record);
  }

  /**
   * Una ficha escrita sin conexión.
   *
   * Se guarda el **parche**, no la ficha entera: si mientras tanto alguien
   * cambió otro campo desde otro dispositivo, subir la ficha completa lo
   * machacaría. Con el parche solo viaja lo que este escritor tocó.
   */
  captureEntityWrite(input: {
    projectId: string;
    entityId: string;
    name: string;
    patch: Record<string, unknown>;
    isNew: boolean;
    serverUpdatedAt?: string | null;
    snapshot?: Record<string, unknown>;
  }): Promise<OfflineRecord> {
    const snapshot = structuredClone(input), owner = this.currentUserId(), key = `entity:${owner}:${input.projectId}:${input.entityId}`;
    this.saveLocks ??= new Map();
    const operation = (this.saveLocks.get(key) ?? Promise.resolve()).catch(() => {}).then(() => {
      if (owner !== this.currentUserId()) throw new Error('La cuenta cambió antes de guardar la ficha.');
      return this.captureEntityWriteLocked(snapshot);
    });
    this.saveLocks.set(key, operation);
    void operation.finally(() => { if (this.saveLocks?.get(key) === operation) this.saveLocks.delete(key); }).catch(() => {});
    return operation;
  }

  private async captureEntityWriteLocked(input: {
    projectId: string; entityId: string; name: string; patch: Record<string, unknown>; isNew: boolean;
    serverUpdatedAt?: string | null; snapshot?: Record<string, unknown>;
  }): Promise<OfflineRecord> {
    const userId = this.currentUserId();
    if (!userId) throw new Error('Inicia sesión para guardar sin conexión.');

    const existing = (await this.list(input.projectId)).find(
      record => record.kind === 'ENTITY_SHEET' && record.remoteId === input.entityId,
    );
    const accumulated = { ...readPatch(existing), ...input.patch,
      ...(input.patch['data'] ? {data:{ ...(readPatch(existing)['data'] as Record<string,unknown> ?? {}), ...(input.patch['data'] as Record<string,unknown>) }} : {}) };
    const snapshot = input.snapshot ?? existing?.payload['snapshot'] as Record<string,unknown> | undefined;

    const record: OfflineRecord = {
      localId: existing?.localId ?? crypto.randomUUID(),
      userId,
      projectId: input.projectId,
      remoteId: input.entityId,
      kind: 'ENTITY_SHEET',
      title: input.name,
      payload: {
        // Los parches se acumulan: dos correcciones seguidas sin red suben
        // como una sola ficha con las dos.
        snapshot: snapshot ? { ...snapshot, ...accumulated, data: { ...(snapshot['data'] as Record<string,unknown> ?? {}), ...(accumulated['data'] as Record<string,unknown> ?? {}) } } : undefined,
        patch: accumulated,
        isNew: input.isNew || (existing?.syncState !== 'SYNCED' && Boolean(existing?.payload['isNew'])),
        content: String(input.patch['summary'] ?? existing?.payload['content'] ?? ''),
      },
      baseVersion: existing?.baseVersion ?? null,
      serverUpdatedAt: existing?.syncState !== 'SYNCED' && existing ? existing.serverUpdatedAt : input.serverUpdatedAt ?? existing?.serverUpdatedAt ?? null,
      syncState: 'LOCAL',
      lastError: null,
      updatedAt: new Date().toISOString(),
    };

    record.localRevision = crypto.randomUUID();
    if (existing?.syncState === 'CONFLICT') {
      record.syncState = 'CONFLICT'; record.lastError = existing.lastError;
      await this.commit(record, null); return record;
    }
    return this.enqueue(record);
  }

  /**
   * Una lápida: algo que se borró aquí y el servidor todavía no sabe.
   *
   * Sin esto, borrar un capítulo sin conexión no llegaría nunca al servidor y
   * reaparecería en el siguiente dispositivo. Un borrado que no se propaga es
   * peor que un borrado que falla: el escritor cree que lo hizo.
   */
  async captureDelete(input: {
    projectId: string;
    remoteId: string;
    kind: OfflineKind;
    title: string;
    baseVersion?: number | null;
    serverUpdatedAt?: string | null;
    snapshot?: Record<string, unknown>;
  }): Promise<OfflineRecord> {
    const userId = this.currentUserId();
    if (!userId) throw new Error('Inicia sesión para borrar sin conexión.');

    // A DELETE ACK confirms the trash operation, NOT the pending manuscript.
    // Preserve unacknowledged prose separately in the existing recovery store
    // before replacing its outbox entry. Otherwise restore + another save could
    // overwrite the only copy of text that never reached the server.
    const existing = (await this.list(input.projectId)).find(record => record.remoteId === input.remoteId);
    let recoveryCopyId=existing?.payload['trashRecoveryCopyId'];
    if(existing&&existing.syncState!=='SYNCED'&&typeof recoveryCopyId!=='string'
      &&(existing.kind==='CHAPTER'||existing.kind==='SCENE')){
      // A durable localRevision is already a UUID. Reuse it as the recovery id
      // so a crash between these two commits can retry without duplicating it.
      recoveryCopyId=existing.localRevision??crypto.randomUUID();
      await this.commit({...existing,localId:recoveryCopyId as string,localRevision:crypto.randomUUID(),remoteId:null,baseVersion:null,
        payload:{...existing.payload,deleted:false,recoverySourceDocumentId:input.remoteId},syncState:'CONFLICT',
        lastError:'Borrador conservado antes de enviar a la papelera. Puedes recuperarlo o exportarlo; no se sincroniza automáticamente.',updatedAt:new Date().toISOString()},null);
    }
    const record: OfflineRecord = {
      localId: existing?.localId ?? crypto.randomUUID(),
      userId,
      projectId: input.projectId,
      remoteId: input.remoteId,
      kind: input.kind,
      title: input.title,
      payload: { ...input.snapshot,...existing?.payload,localWriterId:this.localWriterId,deleted: true,trashRecoveryCopyId:recoveryCopyId??null },
      baseVersion: existing && existing.syncState!=='SYNCED' ? existing.baseVersion : input.baseVersion ?? existing?.baseVersion ?? null,
      serverUpdatedAt: existing?.syncState !== 'SYNCED' && existing ? existing.serverUpdatedAt : input.serverUpdatedAt ?? existing?.serverUpdatedAt ?? null,
      syncState: 'LOCAL',
      lastError: null,
      updatedAt: new Date().toISOString(),
    };

    const queued: OfflineQueueItem = {
      id: record.localId,
      localId: record.localId,
      userId,
      projectId: input.projectId,
      operation: 'DELETE',
      force: false,
      createdAt: new Date().toISOString(),
    };
    const next:OfflineRecord={...record,localRevision:crypto.randomUUID(),syncState:existing?.syncState==='CONFLICT'?'CONFLICT':'PENDING'};
    await this.commit(next,next.syncState==='CONFLICT'?null:queued);return next;
  }

  async enqueueAllLocal(projectId: string): Promise<void> {
    const records = await this.list(projectId);
    await Promise.all(records.filter(record => record.syncState === 'LOCAL').map(record => {
      const next:OfflineRecord = {...record,syncState:'PENDING',updatedAt:new Date().toISOString()};
      // A conflict or a newer edit may have arrived since the discovery read.
      return this.commit(next,this.queueItem(next),record);
    }));
  }

  async queue(projectId: string): Promise<OfflineQueueItem[]> {
    return ownedBy(await this.persistence.listQueue(projectId), this.currentUserId());
  }

  /**
   * Persists an already optimized image until private storage is reachable.
   *
   * Only the <= 5 MiB WebP enters the device database. Keeping the camera
   * original here would multiply SQLite/Base64 memory use on Android and make
   * a background retry much more expensive than the upload itself.
   */
  async captureMediaUpload(input: UploadMediaInput): Promise<OfflineMediaUpload> {
    const userId = this.currentUserId();
    if (!userId) throw new Error('Inicia sesión para guardar imágenes sin conexión.');
    if (!input.prepared) throw new Error('La imagen debe optimizarse antes de guardarla sin conexión.');
    if (input.file.size > MAX_MEDIA_FILE_BYTES) throw new Error('La imagen optimizada supera el límite local de 5 MB.');

    const id = input.mediaId ?? crypto.randomUUID();
    const { file, ...storedInput } = { ...input, mediaId: id };
    const upload: OfflineMediaUpload = {
      id,
      userId,
      projectId: input.projectId,
      input: storedInput,
      file,
      fileName: file.name,
      fileType: file.type,
      fileLastModified: file.lastModified,
      createdAt: new Date().toISOString(),
      lastError: null,
    };
    await this.persistence.putMediaUpload(upload);
    return upload;
  }

  async listAllMediaUploads(): Promise<OfflineMediaUpload[]> {
    return ownedBy(await this.persistence.listAllMediaUploads(), this.currentUserId());
  }

  async mediaUploads(projectId: string): Promise<OfflineMediaUpload[]> {
    return ownedBy(await this.persistence.listMediaUploads(projectId), this.currentUserId());
  }

  async removeMediaUpload(id: string): Promise<void> {
    const upload = await this.persistence.getMediaUpload(id);
    if (!belongsToUser(upload, this.currentUserId())) return;
    await this.persistence.removeMediaUpload(id);
  }

  async markMediaError(id: string, message: string): Promise<void> {
    const upload = await this.persistence.getMediaUpload(id);
    if (!belongsToUser(upload,this.currentUserId())) return;
    await this.persistence.putMediaUpload({ ...upload!, lastError:message });
  }
  async markMediaUnlockState(id:string,state:'pending_unlock'|'unlocked'):Promise<void>{
    const upload=await this.persistence.getMediaUpload(id);
    if(!belongsToUser(upload,this.currentUserId()))return;
    await this.persistence.putMediaUpload({...upload!,input:{...upload!.input,unlockState:state}});
  }

  async get(localId: string): Promise<OfflineRecord | null> {
    const record = await this.persistence.getRecord(localId);
    // Null en vez de excepción: para quien no es el dueño, el registro
    // sencillamente no existe. Un error distinto revelaría que sí existe.
    return belongsToUser(record, this.currentUserId()) ? record : null;
  }

  async markSynced(record: OfflineRecord, remote: { id: string; version?: number | null; updatedAt?: string | null }): Promise<void> {
    this.assertOwned(record);
    for(let attempt=0;attempt<8;attempt++){
      const latest=await this.persistence.getRecord(record.localId);if(!latest)return;this.assertOwned(latest);
      const same=sameOfflineRevision(latest,record);
      const next:OfflineRecord={
      ...latest,
      remoteId: remote.id,
      baseVersion: latest.baseVersion===record.baseVersion?(remote.version??latest.baseVersion):latest.baseVersion,
      serverUpdatedAt: remote.updatedAt ?? new Date().toISOString(),
      syncState: same?'SYNCED':latest.syncState,
      payload: latest.kind === 'ENTITY_SHEET' && latest.payload['snapshot'] && remote.updatedAt
        ? { ...latest.payload, snapshot: { ...(latest.payload['snapshot'] as Record<string,unknown>), serverRevision: remote.updatedAt } }
        : latest.payload,
      lastError: latest.syncState==='CONFLICT'?latest.lastError:null,
      updatedAt: new Date().toISOString(),
      };
      if(await this.commit(next,same||next.syncState==='CONFLICT'?null:this.queueItem(next),latest))return;
    }
    // Repeated races leave the outbox intact, never delete the unacknowledged edit.
  }

  async markConflict(record: OfflineRecord, message: string): Promise<void> {
    this.assertOwned(record);
    for(let attempt=0;attempt<8;attempt++){
      const latest=await this.persistence.getRecord(record.localId);if(!latest)return;this.assertOwned(latest);
      if(await this.commit({...latest,syncState:'CONFLICT',lastError:message,updatedAt:new Date().toISOString()},null,latest))return;
    }
  }
  async advanceCreated(record:OfflineRecord,remote:{id:string;version:number;updatedAt:Date}):Promise<void>{
    for(let attempt=0;attempt<8;attempt++){
      const latest=await this.persistence.getRecord(record.localId);if(!latest)return;this.assertOwned(latest);
      const next:OfflineRecord={...latest,remoteId:remote.id,baseVersion:remote.version,serverUpdatedAt:remote.updatedAt.toISOString()};
      if(await this.commit(next,next.syncState==='CONFLICT'?null:this.queueItem(next),latest))return;
    }
    throw new Error('El borrador cambió mientras se confirmaba su creación. Se conserva para reintentar.');
  }

  async returnToLocal(record: OfflineRecord, message: string): Promise<void> {
    this.assertOwned(record);
    const latest=await this.persistence.getRecord(record.localId);if(!latest)return;
    const conflicted=latest.syncState==='CONFLICT';
    await this.commit({
      ...latest, syncState: conflicted?'CONFLICT':'LOCAL', lastError: conflicted?latest.lastError:message, updatedAt: new Date().toISOString(),
    },conflicted?null:this.queueItem(latest),latest);
  }

  async remove(localId: string, expected?: OfflineRecord): Promise<void> {
    // Se comprueba la propiedad antes de borrar: si no, bastaría conocer un
    // `localId` ajeno para destruir el borrador de otra cuenta.
    const record = await this.persistence.getRecord(localId);
    if (!record || !belongsToUser(record, this.currentUserId())) return;
    await this.persistence.removeRecord(localId, expected ?? record);
  }

  /** Solo retira lo de la sesión actual dentro de ese proyecto. */
  async clearProject(projectId: string): Promise<void> {
    const records = await this.list(projectId);
    const mediaUploads = await this.mediaUploads(projectId);
    await Promise.all([
      ...records.map(record => this.persistence.removeRecord(record.localId)),
      ...mediaUploads.map(upload => this.persistence.removeMediaUpload(upload.id)),
      this.removeStoryCompilerSnapshot(projectId),
    ]);
  }

  /**
   * Retira los borradores de la sesión actual, no los de todo el dispositivo.
   *
   * Antes vaciaba el almacén entero, con lo que una limpieza hecha por una
   * cuenta destruía el trabajo sin sincronizar de otra.
   */
  async clearAll(): Promise<void> {
    const userId = this.currentUserId();
    if (!userId) return;
    // Capture the owner once: switching accounts while reading must never
    // combine one account's drafts with another account's uploads/checkpoints.
    const [allRecords, allUploads, allSnapshots] = await Promise.all([
      this.persistence.listAllRecords(),
      this.persistence.listAllMediaUploads(),
      this.persistence.listStoryCompilerSnapshots(userId),
    ]);
    if (this.currentUserId() !== userId) throw new Error('La cuenta cambió durante la limpieza local.');
    const records = ownedBy(allRecords, userId);
    const mediaUploads = ownedBy(allUploads, userId);
    const snapshots = ownedBy(allSnapshots, userId);
    await Promise.all([
      ...records.map(record => this.persistence.removeRecord(record.localId)),
      ...mediaUploads.map(upload => this.persistence.removeMediaUpload(upload.id)),
      ...snapshots.map(snapshot => this.persistence.removeStoryCompilerSnapshot(snapshot.id)),
    ]);
  }

  /** Purga total del dispositivo. Reservada a mantenimiento explícito. */
  async wipeDevice(): Promise<void> {
    await this.persistence.clearAll();
  }

  private assertOwned(record: OfflineRecord): void {
    if (!belongsToUser(record, this.currentUserId())) {
      throw new Error('Ese borrador no pertenece a la sesión actual.');
    }
  }
}
