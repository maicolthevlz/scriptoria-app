import { Injectable, inject } from '@angular/core';
import {enterAdCriticalFlow} from '../../domains/monetization/ad-critical-flow';
import { Capacitor } from '@capacitor/core';

import { OfflineLibraryService } from '../../domains/offline/offline-library.service';
import { OfflineStoreService } from '../../domains/offline/offline-store.service';
import {
  CreateDocumentInput,
  DocumentEntityLink,
  DocumentPage,
  DocumentType,
  DocumentVersion,
  NarrativeDocument,
  SaveDocumentInput,
} from '../../domains/documents/document.models';
import { DocumentListQuery, DocumentRepository } from '../repositories/document.repository';
import { SupabaseDocumentRepository } from './supabase-document.repository';
import { canRetryLater, knownOffline } from './offline-save-policy';
import { newLocalId } from '../../domains/offline/local-id';
import {
  applyPending,
  isPending,
  mergePending,
  readPendingDocumentState,
} from '../../domains/offline/pending-document';
import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { DOCUMENT_VERSION_CONFLICT_MESSAGE, isDocumentVersionConflict } from '../../core/document-version-conflict';
import {dataFailureKind,mayUseLocalAfter} from '../../core/data-access-failure';
import {withDocumentSaveLock} from '../../core/document-save-lock';
import { SessionService } from '../../core/services';
import { OfflineRecord } from '../../domains/offline/offline.models';

/**
 * El guardado no salió, pero el texto está a salvo en este dispositivo.
 *
 * Es un error y no un valor de retorno a propósito: quien llama tiene que
 * enterarse y decir algo distinto de «Guardado». Lo que no puede es tratarlo
 * como un fallo cualquiera, y por eso lleva su propio tipo.
 */
export class OfflineSaveQueued extends Error {
  constructor(readonly localId: string) {
    super('Guardado en este dispositivo. Se enviará al recuperar la conexión.');
    this.name = 'OfflineSaveQueued';
  }
}

/**
 * El repositorio de documentos que sabe que existe el modo avión.
 *
 * En las **lecturas**: si la red falla se contesta con la copia local, y si la
 * red responde se refresca esa copia de paso. Sin lo primero, una obra
 * descargada estaría en el disco sin que nadie la mirara.
 *
 * En las **escrituras**: nunca se finge el éxito. Un guardado que no sale se
 * queda en el dispositivo y en la cola, y quien llama se entera por
 * `OfflineSaveQueued`. Decir «Guardado» cuando el texto no ha subido es la
 * peor mentira posible aquí: el escritor cierra el portátil tranquilo y el
 * capítulo no existe en ninguna parte.
 */
@Injectable({ providedIn: 'root' })
export class OfflineAwareDocumentRepository extends DocumentRepository {
  private readonly localCaptures = new Map<string, Promise<OfflineRecord>>();
  private readonly session = inject(SessionService);
  private readonly remote = inject(SupabaseDocumentRepository);
  private readonly library = inject(OfflineLibraryService);
  private readonly drafts = inject(OfflineStoreService);
  private readonly sync = inject(SyncEngineService);

  override async list(query: DocumentListQuery): Promise<DocumentPage> {
    const owner = this.session.user()?.id;
    this.assertAccount(owner);
    // Sin red no se sale a preguntar: se contesta con lo que hay. Esperar a
    // que el navegador dé la petición por perdida dejaba el índice en
    // «Cargando…» varios segundos teniendo la obra en el disco.
    if (knownOffline() || Capacitor.getPlatform() === 'android') {
      const local = await this.cachedList(query);
      if (local) return local;
    }

    try {
      const page = await this.remote.list(query);
      this.assertAccount(owner);
      // El índice completo manda: reemplaza. Una lista filtrada —la pantalla
      // de capítulos siempre lo está— se **suma** a lo que ya hubiera, para no
      // dejar media obra invisible sin red ni borrar las escenas al mirar los
      // capítulos.
      if (isWholeProjectQuery(query)&&!page.hasMore) {
        void this.library.remember(query.projectId, 'DOCUMENT_LIST', query.projectId, page.items);
      } else if (!query.search) {
        void this.library.mergeList(query.projectId, 'DOCUMENT_LIST', page.items);
      }
      // Los creados aquí y todavía sin subir se mezclan en el índice: si no,
      // un capítulo escrito en un avión no aparecería en su propia obra hasta
      // volver a tener red.
      const pendientes = await this.drafts.pendingInProject(query.projectId).catch(() => []);
      this.assertAccount(owner);
      return pendientes.length ? { ...page, items: mergePending(page.items, pendientes) } : page;
    } catch (error) {
      this.assertAccount(owner);
      if(!mayUseLocalAfter(error))throw error;
      const local = await this.cachedList(query);
      if (!local) throw error;
      return local;
    }
  }

  /**
   * El índice tal y como lo tiene este dispositivo, o nulo si no hay copia.
   *
   * Aplica los filtros que habría aplicado el servidor: pedir los capítulos y
   * recibir también las escenas es peor que un error honesto.
   */
  private async cachedList(query: DocumentListQuery): Promise<DocumentPage | null> {
    const cached = await this.library.readDocumentList(query.projectId);
    if (!cached) return null;
    const pendientes = await this.drafts.pendingInProject(query.projectId).catch(() => []);
    const items = filterCached(mergePending(cached.map(reviveDates), pendientes), query);
    return { items, page: 0, pageSize: items.length, hasMore: false };
  }

  override async get(projectId: string, documentId: string): Promise<NarrativeDocument> {
    const owner = this.session.user()?.id;
    this.assertAccount(owner);
    // Lo primero, siempre: ¿hay algo escrito aquí que todavía no ha subido?
    // Si lo hay, eso es el documento. Enseñar la versión del servidor con el
    // trabajo del escritor esperando en una cola es la peor cara posible de un
    // sistema offline: parece que se perdió una tarde entera.
    const pending = await this.drafts.pendingForDocument(documentId).catch(() => null);
    this.assertAccount(owner);

    if (isPending(pending)) {
      const base = await this.baseFor(projectId, documentId);
      this.assertAccount(owner);
      return applyPending(pending!, base);
    }

    if (knownOffline() || Capacitor.getPlatform() === 'android') {
      const cached = await this.library.readDocument(documentId);
      if (cached) return reviveDates(cached);
      const copy=await this.drafts.copyForDocument(documentId);if(copy)return applyPending(copy,null);
      if (knownOffline()) throw new Error('Este documento aún no está disponible sin conexión en este dispositivo. Los cambios locales se conservan en Recuperación.');
    }

    try {
      const document = await this.remote.get(projectId, documentId);
      this.assertAccount(owner);
      void this.library.remember(projectId, 'DOCUMENT', documentId, document);
      return document;
    } catch (error) {
      this.assertAccount(owner);
      if(!mayUseLocalAfter(error))throw error;
      const cached = await this.library.readDocument(documentId);
      if (!cached){const copy=await this.drafts.copyForDocument(documentId);if(copy)return applyPending(copy,null);throw error;}
      return reviveDates(cached);
    }
  }

  /** No pending-draft overlay or offline-cache fallback: callers must not mistake a local copy for a server read. */
  override async getPersistedDocument(projectId: string, documentId: string): Promise<NarrativeDocument> {
    const owner = this.session.user()?.id;
    this.assertAccount(owner);
    const document = await this.remote.get(projectId, documentId);
    this.assertAccount(owner);
    return document;
  }

  /**
   * Lo último que se sabe del servidor sobre un documento.
   *
   * Se intenta la red y se cae a la copia local. Devuelve nulo para un
   * capítulo que nació aquí y no ha subido nunca: entonces no hay base sobre
   * la que aplicar nada y el registro local es el documento entero.
   */
  private async baseFor(projectId: string, documentId: string): Promise<NarrativeDocument | null> {
    const owner = this.session.user()?.id;
    this.assertAccount(owner);
    // The pending revision is already the authority for this local read; do
    // not hold it behind a server request just to obtain its cached base.
    const localBase = await this.library.readDocument(documentId);
    this.assertAccount(owner);
    if (localBase) return reviveDates(localBase);
    if (knownOffline() || Capacitor.getPlatform() === 'android' || this.session.localAuthState?.() === 'SESSION_EXPIRED_OFFLINE') return null;
    try {
      const document = await this.remote.get(projectId, documentId);
      this.assertAccount(owner);
      void this.library.remember(projectId, 'DOCUMENT', documentId, document);
      return document;
    } catch(error) {
      this.assertAccount(owner);
      if(!mayUseLocalAfter(error))throw error;
      const cached = await this.library.readDocument(documentId);
      return cached ? reviveDates(cached) : null;
    }
  }

  /* ── Escrituras ──────────────────────────────────────────────────── */

  /**
   * Crear un capítulo, con red o sin ella.
   *
   * El id lo pone el cliente, así que el capítulo existe con su id definitivo
   * desde el primer instante. Con red se crea en el servidor y punto; sin red
   * queda en el disco con su lugar en el índice y sube al aterrizar. Antes
   * esto era sencillamente imposible: sin id del servidor no había por dónde
   * navegar.
   */
  override async create(input: CreateDocumentInput): Promise<NarrativeDocument> {
    const owner = this.session.user()?.id;
    this.assertAccount(owner);
    const id = input.id ?? newLocalId();
    const position = await this.nextPosition(input.projectId);
    this.assertAccount(owner);
    const record = await this.drafts.captureDocumentCreate({
        documentId: id,
        projectId: input.projectId,
        documentType: input.documentType,
        title: input.title.trim(),
        summary: input.summary ?? '',
        parentId: input.parentId ?? null,
        position,
        metadata: input.metadata ?? {},
      });
    this.assertAccount(owner);
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      this.sync.kick();
      void this.sync.watch(input.projectId).catch(() => {});
      return applyPending(record, null);
    }
    try {
      const created=await this.remote.create({...input,id});
      this.assertAccount(owner);
      await this.drafts.markSynced(record,{id:created.id,version:created.version,updatedAt:created.updatedAt.toISOString()});
      this.assertAccount(owner);
      await this.library.remember(input.projectId,'DOCUMENT',created.id,created);return created;
    } catch (error) {
      this.assertAccount(owner);
      if(!canRetryLater(error)){await this.drafts.markConflict(record,'Creación no confirmada. Copia local conservada para revisión.');throw error;}
      this.sync.kick();
      return applyPending(record, null);
    }
  }

  /** La posición siguiente según lo que se sepa del índice, con o sin red. */
  private async nextPosition(projectId: string): Promise<number> {
    const cached = await this.library.readDocumentList(projectId).catch(() => null);
    if (!cached?.length) return 0;
    return Math.max(...cached.map(document => document.position)) + 1;
  }

  /**
   * Guardar.
   *
   * Si la red falla, el texto **no se pierde**: se guarda en este dispositivo
   * y se pone en la cola con su versión base. Pero no se devuelve un documento
   * como si hubiera subido — se lanza `OfflineSaveQueued`, que el editor
   * reconoce y convierte en «Guardado en este dispositivo».
   *
   * Fingir el éxito sería la peor mentira posible en una aplicación de
   * escritura: el escritor cierra el portátil tranquilo y el capítulo no está
   * en ningún servidor.
   */
  override async save(input: SaveDocumentInput): Promise<NarrativeDocument> {
    const leave=enterAdCriticalFlow();
    try {
    const snapshot = structuredClone(input), owner = this.session.user()?.id;
    // Order the LOCAL commit at invocation, not after the remote lease. Later
    // typing must never be replaced by this older snapshot while HTTP waits.
    const prepared = this.queueLocalCapture(snapshot, owner);
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const record = await prepared;
      this.assertAccount(owner);
      this.sync.kick();
      void this.sync.watch(input.projectId).catch(() => {});
      if (record.syncState === 'CONFLICT') throw { code: 'PT409', message: DOCUMENT_VERSION_CONFLICT_MESSAGE };
      throw new OfflineSaveQueued(record.localId);
    }
    return await withDocumentSaveLock(`${input.projectId}:${input.documentId}`,
      async () => this.saveDurably(snapshot, await prepared, owner));
    } finally {leave();}
  }
  override captureLocal(input: SaveDocumentInput): Promise<void> {
    return this.queueLocalCapture(structuredClone(input), this.session.user()?.id).then(() => undefined);
  }
  private queueLocalCapture(input: SaveDocumentInput, owner: string | undefined): Promise<OfflineRecord> {
    // Document UUIDs are global; retain the key also awaited by trash/restore.
    // Ownership is pinned separately for every queued operation.
    const key = input.documentId;
    const previous = this.localCaptures.get(key) ?? Promise.resolve();
    const operation = previous.catch(() => {}).then(() => this.captureLocalOrdered(input, owner));
    this.localCaptures.set(key, operation);
    void operation.finally(() => {
      if (this.localCaptures.get(key) === operation) this.localCaptures.delete(key);
    }).catch(() => {});
    return operation;
  }
  private assertAccount(owner: string | undefined): void {
    if (!owner || this.session.user()?.id !== owner) {
      throw new Error('La cuenta cambió durante el guardado. No se enviará ni reasignará el borrador a otra cuenta.');
    }
  }
  private async captureLocalOrdered(input: SaveDocumentInput, owner: string | undefined): Promise<OfflineRecord> {
    this.assertAccount(owner);
    const pending = await this.drafts.pendingForDocument(input.documentId);
    this.assertAccount(owner);
    const cached = await this.library.readDocument(input.documentId);
    this.assertAccount(owner);
    return this.drafts.captureDocumentSave({ save: input,
      documentType: (pending?.payload['documentType'] as DocumentType) ?? cached?.documentType ?? 'CHAPTER',
      parentId: cached?.parentId ?? null, position: cached?.position ?? 0,
      baseVersion: pending ? pending.baseVersion : input.expectedVersion });
  }
  private async saveDurably(input: SaveDocumentInput, prepared: OfflineRecord, owner: string | undefined): Promise<NarrativeDocument> {
    this.assertAccount(owner);
    // La versión que manda es la del registro pendiente, no la que trae quien
    // llama. El editor guarda su propia copia del documento y puede quedarse
    // atrás mientras la cola sube en segundo plano; el registro, en cambio,
    // siempre lleva la última versión que el servidor confirmó. Fiarse del
    // parámetro produciría conflictos falsos contra números viejos.
    const pending = await this.drafts.pendingForDocument(input.documentId);
    this.assertAccount(owner);
    const acknowledged = pending ? null : await this.drafts.copyForDocument(input.documentId);
    this.assertAccount(owner);
    const latest = pending ?? acknowledged ?? prepared;
    // The remote lease can be held while another tab durably edits the shared
    // record. Never rebase THIS older tab's prose onto the other tab's ACK.
    // The persistence transaction has retained its displaced revision in Recovery.
    if (prepared.payload['localWriterId'] && latest.payload['localWriterId']
      && prepared.payload['localWriterId'] !== latest.payload['localWriterId']
      && prepared.localRevision !== latest.localRevision) {
      throw { code: 'PT409', message: 'Otra pestaña modificó el documento. Revisa las copias conservadas en Recuperación.' };
    }

    /*
     * Un capítulo que el servidor no ha visto nunca no se puede «guardar»
     * contra él: primero hay que crearlo, y de eso se encarga la cola.
     *
     * Intentarlo devolvería un 4xx —el documento no existe— que no es
     * reintentable, así que el editor le enseñaría un error rojo al escritor
     * por haber escrito en el capítulo que acababa de crear en un avión.
     */
    if (latest.baseVersion === null) {
      this.sync.kick();
      throw new OfflineSaveQueued(prepared.localId);
    }

    const expectedVersion = latest.baseVersion ?? input.expectedVersion;
    // Earlier ACKs may advance the base while this save waits for its lease.
    // Do not recapture prose here: a newer local checkpoint may already exist.
    const local = { ...prepared, baseVersion: expectedVersion,
      // An earlier ACK can change updatedAt without changing the local edit.
      // Match its current CAS token only when it is still THIS exact edit.
      updatedAt: prepared.localRevision && latest.localRevision === prepared.localRevision
        ? latest.updatedAt : prepared.updatedAt };

    try {
      // Keep subsequent edits in the existing conflict record. Only an explicit
      // resolution may resume writes against the server's newer version.
      if (pending?.syncState === 'CONFLICT') throw { code: 'PT409', message: 'Document version conflict' };
      const saved=await this.remote.save({ ...input, expectedVersion:local.baseVersion??expectedVersion });
      this.assertAccount(owner);
      await this.drafts.markSynced(local,{id:saved.id,version:saved.version,updatedAt:saved.updatedAt.toISOString()});
      this.assertAccount(owner);
      await this.library.remember(input.projectId,'DOCUMENT',saved.id,saved);
      return saved;
    } catch (error) {
      this.assertAccount(owner);
      const versionConflict = isDocumentVersionConflict(error);
      if (!versionConflict && !canRetryLater(error)) {
        if(dataFailureKind(error)==='PERMISSION'||dataFailureKind(error)==='NOT_FOUND')await this.drafts.markConflict(local,'Acceso revocado o fuente eliminada. Cambios locales conservados para recuperar/exportar; no se enviarán automáticamente.');
        throw error;
      }

      const cached = await this.library.readDocument(input.documentId);
      const state = pending ? readPendingDocumentState(pending, cached) : null;
      const record = local;

      if (versionConflict) {
        await this.drafts.markConflict(record, DOCUMENT_VERSION_CONFLICT_MESSAGE);
        throw error; // Not "saved", not a network retry, never kick the queue.
      }

      // Se despierta al motor: en cuanto vuelva la red esto sube solo, sin que
      // el escritor tenga que buscar un botón.
      this.sync.kick();
      throw new OfflineSaveQueued(record.localId);
    }
  }

  /**
   * A restore is not an ordinary offline edit: queueing an old snapshot after a
   * connectivity race could later replace newer local writing. It must reach
   * the version-checked remote transaction now or fail without queuing.
   */
  override restoreVersionSnapshot(input: SaveDocumentInput): Promise<NarrativeDocument> {
    return this.remote.restoreVersionSnapshot(input);
  }

  /**
   * A la papelera, con red o sin ella.
   *
   * Sin conexión queda una lápida en la cola. Un borrado que no se propaga es
   * peor que uno que falla: el escritor lo da por hecho y el capítulo
   * reaparece en el siguiente dispositivo.
   */
  override moveToTrash(projectId: string, documentId: string, expectedVersion:number): Promise<void> {
    return withDocumentSaveLock(`${projectId}:${documentId}`,async()=>{
      await this.localCaptures.get(documentId);
      const cached=await this.library.readDocument(documentId);
      // Preserve the full local manuscript and DELETE intent before HTTP, not
      // only after a failed request. Existing pending edits retain their base.
      const local=await this.drafts.captureDelete({projectId,remoteId:documentId,
        kind:cached?.documentType==='SCENE'?'SCENE':'CHAPTER',title:cached?.title??'Documento',baseVersion:expectedVersion,
        snapshot:cached?{content:cached.plainText,contentJson:cached.contentJson,metadata:cached.metadata,summary:cached.summary,
          documentType:cached.documentType,parentId:cached.parentId,position:cached.position,status:cached.status,writingStatus:cached.writingStatus}:undefined});
      if ((Capacitor.getPlatform() === 'android' || knownOffline()) && local.syncState !== 'CONFLICT') {
        this.sync.kick();
        void this.sync.watch(projectId).catch(() => {});
        await this.library.forgetFromList(projectId,'DOCUMENT_LIST',documentId);
        return;
      }
      try{
        if(local.syncState==='CONFLICT'||local.baseVersion===null)throw {code:'PT409',message:DOCUMENT_VERSION_CONFLICT_MESSAGE};
        await this.remote.moveToTrash(projectId,documentId,local.baseVersion);
        await this.drafts.markSynced(local,{id:documentId});
        await this.library.forgetFromList(projectId,'DOCUMENT_LIST',documentId);
      }catch(error){
        if(isDocumentVersionConflict(error)||dataFailureKind(error)==='PERMISSION'||dataFailureKind(error)==='NOT_FOUND'){
          await this.drafts.markConflict(local,'No se aplicó el borrado. Copia local conservada para recuperar/exportar.');throw error;
        }
        if(!canRetryLater(error))throw error;
        await this.library.forgetFromList(projectId,'DOCUMENT_LIST',documentId);this.sync.kick();
      }
    });
  }

  override restore(projectId: string, documentId: string,expectedVersion:number): Promise<void> {
    return withDocumentSaveLock(`${projectId}:${documentId}`,async()=>{
      await this.localCaptures.get(documentId);
      if(await this.drafts.pendingForDocument(documentId))throw {code:'PT409',message:'Hay cambios locales pendientes. Recupéralos o resuelve el conflicto antes de restaurar.'};
      // Explicit, online and version checked. Never queue a restore that might
      // silently undo a later trash operation from another device.
      return this.remote.restore(projectId, documentId,expectedVersion);
    });
  }

  override reorder(
    projectId: string,
    parentId: string | null,
    documentType: DocumentType,
    orderedIds: readonly string[],
  ): Promise<void> {
    return this.remote.reorder(projectId, parentId, documentType, orderedIds);
  }

  override listVersions(projectId: string, documentId: string): Promise<DocumentVersion[]> {
    return this.remote.listVersions(projectId, documentId);
  }

  override listEntityLinks(projectId: string, documentId: string): Promise<DocumentEntityLink[]> {
    return this.remote.listEntityLinks(projectId, documentId);
  }

  override linkEntity(projectId: string, documentId: string, entityId: string, role: string): Promise<void> {
    return this.remote.linkEntity(projectId, documentId, entityId, role);
  }

  override unlinkEntity(projectId: string, linkId: string): Promise<void> {
    return this.remote.unlinkEntity(projectId, linkId);
  }
}

/**
 * Aplica sobre la copia local los filtros que el servidor habría aplicado.
 *
 * Sin esto, la pantalla de capítulos sin red enseñaría también las escenas y
 * lo que está en la papelera: se pidió una cosa y se devolvería otra.
 */
function filterCached(documents: readonly NarrativeDocument[], query: DocumentListQuery): NarrativeDocument[] {
  const search = query.search?.trim().toLowerCase() ?? '';
  return documents
    .filter(document => {
      if (query.documentType && document.documentType !== query.documentType) return false;
      if (query.parentId === null && document.parentId !== null) return false;
      if (query.parentId && document.parentId !== query.parentId) return false;
      if (query.status ? document.status !== query.status : document.status === 'TRASHED') return false;
      if (query.writingStatus && document.writingStatus !== query.writingStatus) return false;
      if (search && !document.title.toLowerCase().includes(search)) return false;
      return true;
    })
    .sort((left, right) => left.position - right.position);
}

/** El índice entero de una obra: sin filtros, sin búsqueda y primera página. */
function isWholeProjectQuery(query: DocumentListQuery): boolean {
  return !query.documentType
    && !query.status
    && !query.writingStatus
    && !query.search
    && (query.parentId === undefined || query.parentId === null)
    && !query.page;
}

/**
 * IndexedDB guarda los `Date` como `Date`, pero un `structuredClone` de ida y
 * vuelta puede devolverlos como cadena según por dónde haya pasado el objeto.
 * Quien recibe un documento espera poder llamar a `.toISOString()`, y un
 * `undefined is not a function` en mitad del editor sin red sería el peor
 * sitio para descubrirlo.
 */
function reviveDates(document: NarrativeDocument): NarrativeDocument {
  return {
    ...document,
    createdAt: new Date(document.createdAt),
    updatedAt: new Date(document.updatedAt),
  };
}
