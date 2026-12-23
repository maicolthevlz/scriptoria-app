import { Injectable, OnDestroy, Optional, signal } from '@angular/core';
import {enterAdCriticalFlow} from '../monetization/ad-critical-flow';
import {ProfileImageStorageAdapter} from '../../data/storage/profile-image-storage.adapter';
import { Network } from '@capacitor/network';
import { Capacitor } from '@capacitor/core';
import { SupabaseDocumentRepository } from '../../data/supabase/supabase-document.repository';
import { SupabaseEntityRepository } from '../../data/supabase/supabase-entity.repository';
import { SupabaseMediaRepository } from '../../data/supabase/supabase-media.repository';
import { QuickIdeaSyncRepository } from '../../data/repositories/quick-idea-sync.repository';
import { EntityUpdate } from '../../data/repositories/entity.repository';
import { NarrativeEntity } from '../entities/entity.models';
import { OfflineMediaUpload, OfflineQueueItem, OfflineRecord } from './offline.models';
import { OfflineStoreService } from './offline-store.service';
import { PendingDocumentState, readPendingDocumentState } from './pending-document';
import { NarrativeDocument } from '../documents/document.models';
import { reconnectDelay } from './sync-backoff';
import { DOCUMENT_VERSION_CONFLICT_MESSAGE, isDocumentVersionConflict } from '../../core/document-version-conflict';
import {withDocumentSaveLock} from '../../core/document-save-lock';
import {dataFailureKind} from '../../core/data-access-failure';
import {ProjectRepository, SessionService} from '../../core/services';
import { OfflineLibraryService } from './offline-library.service';

class OfflineConflictError extends Error {}
export interface OfflineSyncResult { synced: number; conflicts: number; deferred: number; }

@Injectable({ providedIn: 'root' })
export class OfflineSyncService implements OnDestroy {
  readonly online = signal(typeof navigator === 'undefined' || navigator.onLine !== false); readonly syncing = signal(false);
  readonly requiresAuthentication = signal(false);
  private initialized = false;
  private initializationTask?: Promise<void>;
  private destroyed = false;
  private resumeListener: { remove(): Promise<void> } | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private networkListener: Awaited<ReturnType<typeof Network.addListener>> | undefined;
  private readonly browserOnline = () => this.onNetworkChange(true);
  private readonly browserOffline = () => this.onNetworkChange(false);
  /**
   * Habla con los repositorios **concretos**, no con los tokens.
   *
   * Los tokens están decorados por la capa que sabe leer la copia local, y eso
   * aquí sería un desastre silencioso: al comprobar si el documento cambió en
   * el servidor, el decorador devolvería la copia pendiente —la nuestra— y la
   * versión coincidiría siempre consigo misma. Ningún conflicto se detectaría
   * jamás y el trabajo del otro dispositivo se machacaría sin avisar.
   *
   * Este servicio es el único que tiene que ver el servidor tal cual es.
   */
  constructor(
    private readonly store: OfflineStoreService,
    private readonly documents: SupabaseDocumentRepository,
    private readonly entities: SupabaseEntityRepository,
    private readonly ideas: QuickIdeaSyncRepository,
    private readonly media?: SupabaseMediaRepository,
    private readonly projects?:ProjectRepository,
    private readonly sessions?: SessionService,
    private readonly library?: OfflineLibraryService,
    @Optional() private readonly profileImages:ProfileImageStorageAdapter|null=null,
  ) {}

  initialize(): Promise<void> {
    return this.initializationTask ??= this.initializeOnce();
  }

  private async initializeOnce(): Promise<void> {
    if (this.initialized) return; this.initialized = true;
    try {
      this.online.set((await Network.getStatus()).connected);
      this.networkListener = await Network.addListener('networkStatusChange', status => this.onNetworkChange(status.connected));
    }
    catch {
      this.online.set(navigator.onLine);
      window.addEventListener('online', this.browserOnline);
      window.addEventListener('offline', this.browserOffline);
    }
    if (Capacitor.isNativePlatform()) {
      // Best effort foreground trigger, not a claim of background execution.
      // Registration failure must not disable the existing network listener.
      void import('@capacitor/app').then(async ({ App }) => {
        const listener = await App.addListener('appStateChange', state => {
          if (state.isActive) void this.resumeSync();
        });
        if (this.destroyed) await listener.remove();
        else this.resumeListener = listener;
      }).catch(() => undefined);
    }
  }

  async resumeSync(): Promise<void> {
    if (this.destroyed) return;
    try {
      const status = await Network.getStatus();
      if (this.destroyed) return;
      this.online.set(status.connected);
      clearTimeout(this.reconnectTimer);
      if (status.connected) this.reconnectTimer = setTimeout(() => {
        if (!this.destroyed && this.online()) void this.syncEverything().catch(() => undefined);
      }, reconnectDelay());
    } catch { /* Keep durable queue; the existing retry/reconnect path remains. */ }
  }

  /**
   * Al recuperar la red, se sube lo pendiente sin que nadie lo pida.
   *
   * Hasta ahora sincronizar era manual: había que entrar en la pantalla de
   * offline y pulsar un botón. Quien escribió en el metro y guardó el móvil
   * llegaba a casa con el capítulo todavía sin subir, y sin saberlo.
   *
   * Solo al pasar de sin red a con red. Un `online` que ya era `true` no
   * dispara nada: los cambios de estado repetidos son comunes en móvil y
   * sincronizar en cada uno sería castigar la batería.
   */
  private onNetworkChange(connected: boolean): void {
    const wasOffline = !this.online();
    this.online.set(connected);
    if (!connected) clearTimeout(this.reconnectTimer);
    if (connected && wasOffline) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        if (this.online()) void this.syncEverything().catch(() => undefined);
      }, reconnectDelay());
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.reconnectTimer);
    void this.networkListener?.remove();
    void this.resumeListener?.remove();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.browserOnline);
      window.removeEventListener('offline', this.browserOffline);
    }
  }

  /**
   * Sube lo pendiente de todas las obras.
   *
   * Recorre proyecto por proyecto porque la cola está indexada así. Un
   * proyecto que falle no detiene a los demás: el resultado suma lo que se
   * pudo y lo que no.
   */
  async syncEverything(): Promise<OfflineSyncResult> {
    const owner = this.sessions?.user()?.id;
    const total: OfflineSyncResult = { synced: 0, conflicts: 0, deferred: 0 };
    let records: OfflineRecord[];
    let mediaUploads: OfflineMediaUpload[];
    try {
      [records, mediaUploads] = await Promise.all([
        this.store.listAll(),
        this.store.listAllMediaUploads(),
      ]);
    } catch { return total; }

    const projects = [...new Set(
      [
        ...records.filter(record => record.syncState === 'PENDING' || record.syncState === 'LOCAL').map(record => record.projectId),
        ...mediaUploads.map(upload => upload.projectId),
      ],
    )];

    for (const projectId of projects) {
      try {
        await this.store.enqueueAllLocal(projectId);
        const result = await this.syncProject(projectId);
        total.synced += result.synced;
        total.conflicts += result.conflicts;
        total.deferred += result.deferred;
      } catch { total.deferred += records.filter(record => record.projectId === projectId && ['LOCAL','PENDING'].includes(record.syncState)).length
        + mediaUploads.filter(upload => upload.projectId === projectId).length; }
    }

    // Refresh only explicitly completed downloads, after replay. Pending local
    // records remain authoritative overlays; this is never a manuscript merge.
    if (this.library && Capacitor.getPlatform() === 'android' && this.online() && owner) {
      try {
        await this.library.refresh();
        for (const copy of this.library.downloaded().filter(copy => copy.complete === true)) {
          if (!this.online() || this.sessions?.user()?.id !== owner) break;
          try { await this.library.download(copy.projectId); } catch { /* The last committed pieces remain available. */ }
        }
      } catch { /* A failed pull must not erase or acknowledge any local edit. */ }
    }

    return total;
  }

  async syncProject(projectId: string): Promise<OfflineSyncResult> {
    if (this.syncing()) return { synced: 0, conflicts: 0, deferred: 0 };
    // Acquire before the first await: reconnect and automatic save can arrive together.
    this.syncing.set(true); const leaveAdCritical=enterAdCriticalFlow();const result: OfflineSyncResult = { synced: 0, conflicts: 0, deferred: 0 };
    const owner = this.sessions?.user()?.id;
    const accountChanged = () => Boolean(this.sessions && (!owner || this.sessions.user()?.id !== owner));
    let transportBlocked = false;
    try {
      await this.initialize();
      const [queue, mediaUploads] = await Promise.all([
        this.store.queue(projectId),
        this.store.mediaUploads(projectId),
      ]);
      if (!this.online() || accountChanged()) return { synced: 0, conflicts: 0, deferred: queue.length + mediaUploads.length };
      if(this.projects&&(queue.length||mediaUploads.some(upload=>!upload.input.profileAvatar))){
        let lifecycle;
        try{lifecycle=await this.projects.lifecycle(projectId);}
        catch{return {synced:0,conflicts:0,deferred:queue.length+mediaUploads.length};}
        if(lifecycle.state==='TRASHED'){
          // A queued, revision-checked restore must run before the lifecycle
          // fence; otherwise an offline restore could never leave the trash.
          for(let i=0;i<queue.length;i++){
            const record=await this.store.get(queue[i].localId);
            const status=(record?.payload['mutation'] as Record<string,unknown>|undefined)?.['status'];
            if(record?.kind!=='WORKSPACE'||record.payload['target']!=='PROJECT'||!['ACTIVE','ARCHIVED'].includes(String(status)))continue;
            try{
              await withDocumentSaveLock(`${record.projectId}:${record.remoteId}`,async()=>{
                const latest=await this.store.get(record.localId);
                if(accountChanged()||!latest||latest.syncState!=='PENDING')throw new Error('La restauración cambió. La copia se conserva.');
                await this.store.markSynced(latest,await this.projects!.syncWorkspace(latest,queue[i].force));
              });
              queue.splice(i,1);result.synced++;lifecycle=await this.projects.lifecycle(projectId);
            }catch(error){
              if(isDocumentVersionConflict(error))await this.store.markConflict(record,'El proyecto cambió. Compara su configuración antes de restaurarlo.');
              return {...result,deferred:queue.length+mediaUploads.length};
            }
            break;
          }
        }
        if(!['ACTIVE','ARCHIVED'].includes(lifecycle.state)){
          const message=lifecycle.state==='TRASHED'
            ?'El proyecto está en la papelera. Restaura el proyecto antes de sincronizar; la copia local se conserva.'
            :'El proyecto fue eliminado o ya no es accesible. La copia local se conserva en Recuperación para exportarla; no se subirá automáticamente.';
          for(const item of queue){const record=await this.store.get(item.localId);if(record&&record.syncState==='PENDING'){await this.store.markConflict(record,message);result.conflicts++;}}
          result.deferred+=mediaUploads.length;return result;
        }
      }
      for (let index = 0; index < queue.length; index++) {
        if (!this.online() || accountChanged() || transportBlocked) {
          result.deferred += queue.length - index;
          break;
        }
        const item = queue[index];
        const record = await this.store.get(item.localId);
        if (!record) {
          await this.store.remove(item.localId);
          continue;
        }
        try { await withDocumentSaveLock(`${record.projectId}:${record.remoteId??record.localId}`,async()=>{
          const latest=await this.store.get(item.localId);if(accountChanged()||!latest||latest.syncState==='SYNCED'||latest.syncState==='CONFLICT')return;
          const remote=await this.syncRecord(latest,item);await this.store.markSynced(latest,remote);result.synced++;this.requiresAuthentication.set(false);
        }); }
        catch (error) {
          const versionConflict = isDocumentVersionConflict(error);
          const message = versionConflict && record.kind!=='WORKSPACE' ? DOCUMENT_VERSION_CONFLICT_MESSAGE
            : error instanceof Error ? error.message : 'No se pudo sincronizar.';
          const latestRecord = await this.store.get(item.localId) ?? record;
          if (error instanceof OfflineConflictError || versionConflict||dataFailureKind(error)==='PERMISSION'||dataFailureKind(error)==='NOT_FOUND') { await this.store.markConflict(latestRecord, message); result.conflicts++; }
          else {
            await this.store.returnToLocal(latestRecord, message); result.deferred++;
            if (dataFailureKind(error) === 'AUTH') this.requiresAuthentication.set(true);
            // A failed request does not prove that the physical connection is
            // down. Stop this burst, then retry with backoff on the same Wi-Fi.
            transportBlocked = this.looksOffline(error) || dataFailureKind(error) === 'AUTH' || dataFailureKind(error) === 'SERVER';
          }
        }
      }
      for (let index = 0; index < mediaUploads.length; index++) {
        const upload = mediaUploads[index];
        if(upload.input.profileAvatar){
          if(!this.online()||accountChanged()||!this.profileImages){result.deferred++;continue;}
          try{await this.profileImages.resume(upload);if(accountChanged()){result.deferred++;continue;}await this.store.removeMediaUpload(upload.id);result.synced++;}
          catch{result.deferred++;await this.store.markMediaError(upload.id,'Foto guardada localmente. Falta desbloquear o confirmar la subida de perfil.');}
          continue;
        }
        if (!this.media) {
          result.deferred += mediaUploads.length - index;
          break;
        }
        if (!this.online() || accountChanged() || transportBlocked) {
          result.deferred += mediaUploads.length - index;
          break;
        }
        try {
          const asset = await this.media.upload(this.mediaInput(upload));
          if (accountChanged()) { result.deferred += mediaUploads.length-index; break; }
          await this.completeMediaUpload(upload, asset.id);
          await this.store.removeMediaUpload(upload.id);
          result.synced++;
          this.requiresAuthentication.set(false);
        } catch (error) {
          result.deferred++;
          if (dataFailureKind(error) === 'AUTH') this.requiresAuthentication.set(true);
          transportBlocked = this.looksOffline(error) || dataFailureKind(error) === 'AUTH' || dataFailureKind(error) === 'SERVER';
          if (this.store.markMediaError) await this.store.markMediaError(upload.id, 'La imagen sigue guardada localmente. ' + (dataFailureKind(error) === 'AUTH' ? 'Inicia sesión para sincronizar.' : 'No se pudo confirmar la subida.'));
        }
      }
    } finally { this.syncing.set(false);leaveAdCritical(); }
    return result;
  }

  private mediaInput(upload: OfflineMediaUpload) {
    return {
      ...upload.input,
      projectId: upload.projectId,
      mediaId: upload.id,
      file: new File([upload.file], upload.fileName, {
        type: upload.fileType,
        lastModified: upload.fileLastModified,
      }),
    };
  }

  /** Replays the small links that depended on the image id after upload. */
  private async completeMediaUpload(upload: OfflineMediaUpload, mediaId: string): Promise<void> {
    const metadata = upload.input.metadata ?? {};
    const projectVisual = metadata['projectVisual'];
    if (projectVisual === 'cover' || projectVisual === 'representative') {
      await this.media?.setProjectVisual(upload.projectId, projectVisual, mediaId);
    }

    const ideaId = metadata['quickIdeaId'];
    if (typeof ideaId === 'string' && ideaId) {
      await this.ideas.attachMedia(upload.projectId, ideaId, mediaId);
    }

    const fieldKey = metadata['dynamicFieldKey'];
    if (typeof fieldKey === 'string' && fieldKey && upload.input.entityId) {
      await this.entities.patchData(upload.projectId, upload.input.entityId, { [fieldKey]: mediaId });
    }
  }

  private async syncRecord(record: OfflineRecord, queue: OfflineQueueItem): Promise<{ id: string; version?: number | null; updatedAt?: string | null }> {
    if(record.kind==='WORKSPACE'){
      if(!this.projects)throw new Error('La sincronización de ajustes no está disponible. La copia local se conserva.');
      return this.projects.syncWorkspace(record,queue.force);
    }
    if (queue.operation === 'DELETE'||record.payload['deleted']===true) return this.syncDelete(record);
    if (record.kind === 'IDEA') return this.syncIdea(record, queue.force);
    if (record.kind === 'CHAPTER' || record.kind === 'SCENE') return this.syncDocument(record, queue.force);
    return this.syncEntity(record, queue.force);
  }

  /**
   * Un borrado hecho sin conexión.
   *
   * Si el servidor ya no lo tiene, el borrado está hecho: no es un fallo. Esa
   * distinción importa, porque si no la sala de borrados se atascaría para
   * siempre en algo que ya no existe.
   */
  private async syncDelete(record: OfflineRecord): Promise<{ id: string; version?:number; updatedAt: string }> {
    if (record.kind === 'IDEA') throw new OfflineConflictError('El borrado remoto de esta idea requiere revisión. La copia local se conserva.');
    if (!record.remoteId) return { id: record.localId, updatedAt: new Date().toISOString() };

    if (record.kind === 'CHAPTER' || record.kind === 'SCENE') {
      if(record.baseVersion===null)throw new OfflineConflictError('Borrado antiguo sin revisión base. Copia local conservada; revisa el estado remoto antes de confirmar.');
      try {
        await this.documents.moveToTrash(record.projectId, record.remoteId,record.baseVersion);
      } catch (error) {
        if (isDocumentVersionConflict(error)) {
          const current = await this.documents.get(record.projectId,record.remoteId);
          if (current.status === 'TRASHED') return {id:current.id,version:current.version,updatedAt:current.updatedAt.toISOString()};
        }
        // Only a typed missing source is a successful no-op. Generic messages
        // (or a denied SELECT hidden by RLS) must not acknowledge a deletion.
        if ((error as {code?:string})?.code!=='PT404') throw error;
      }
    } else if (record.kind === 'ENTITY_SHEET') {
      const current = await this.entities.get(record.projectId, record.remoteId);
      if (current.status === 'TRASHED') return { id: current.id, updatedAt: current.serverRevision ?? current.updatedAt.toISOString() };
      if (!record.serverUpdatedAt) throw new OfflineConflictError('Borrado de ficha sin revisión base. Confirma la versión antes de sincronizar.');
      if ((current.serverRevision ?? current.updatedAt.toISOString()) !== record.serverUpdatedAt) throw new OfflineConflictError('La ficha cambió en otro dispositivo antes del borrado.');
      await this.entities.moveToTrash(record.projectId, record.remoteId, record.serverUpdatedAt);
    }

    return { id: record.remoteId, updatedAt: new Date().toISOString() };
  }

  private async syncIdea(record: OfflineRecord, force: boolean): Promise<{ id: string; updatedAt: string }> {
    const content = String(record.payload['content'] ?? '') || record.title;
    if (record.remoteId) {
      const updatedAt = await this.ideas.getUpdatedAt(record.projectId, record.remoteId);
      if (force && record.payload['resolutionBase'] !== updatedAt) throw new OfflineConflictError('La idea cambió después de la comparación. Vuelve a comparar.');
      if (!force && (!record.serverUpdatedAt || updatedAt !== record.serverUpdatedAt)) throw new OfflineConflictError('La idea cambió en otro dispositivo. Elige qué versión conservar.');
      return this.ideas.update(record.projectId, record.remoteId, record.title, content, updatedAt);
    }
    try { return await this.ideas.create(record.projectId, record.title, content, record.localId); }
    catch (error) {
      if (!alreadyCreated(error)) throw error;
      const current = await this.ideas.get(record.projectId,record.localId);
      if (current.title === record.title && current.content === content) return current;
      throw new OfflineConflictError('La idea creada cambió antes de recibir la confirmación. Se conserva la copia local.');
    }
  }

  private async syncDocument(record: OfflineRecord, force: boolean): Promise<{ id: string; version: number; updatedAt: string }> {
    /*
     * `baseVersion` nulo significa que el servidor no ha visto esto nunca: el
     * capítulo nació en este dispositivo. Se crea **con su id**, que ya lo
     * puso el cliente, y por eso la subida no cambia ninguna dirección ni
     * ningún enlace: el capítulo llevaba su identidad definitiva desde el
     * primer momento.
     */
    if (record.baseVersion === null) {
      const state = readPendingDocumentState(record, null);
      const created = await this.documents.create({
        id: record.remoteId ?? record.localId,
        projectId: record.projectId,
        parentId: state.parentId,
        documentType: state.documentType,
        title: state.title,
        summary: state.summary ?? undefined,
        metadata: state.metadata,
      });
      if(created.status==='TRASHED')throw new OfflineConflictError('El documento está en la papelera. Se conserva la copia local, sin restauración automática.');
      if (created.version > 1) {
        if (documentIntentMatches(created,state)) return {id:created.id,version:created.version,updatedAt:created.updatedAt.toISOString()};
        throw new OfflineConflictError('La identidad creada ya contiene revisiones remotas. Conserva ambas copias.');
      }
      /*
       * Se anota **antes** de guardar el contenido que el servidor ya conoce
       * este documento.
       *
       * Si la red se corta justo entre el `create` y el `save` —que es un
       * hueco pequeño pero real—, el reintento tiene que actualizar y no
       * volver a crear. Sin esta línea, cada reintento dejaría un capítulo
       * duplicado en la obra del escritor.
       */
      record.remoteId = created.id;
      record.baseVersion = created.version;
      record.serverUpdatedAt = created.updatedAt.toISOString();
      if(this.store.advanceCreated)await this.store.advanceCreated(record,created);else await this.store.enqueue(record,force);

      const saved = await this.documents.save({
        projectId: record.projectId,
        documentId: created.id,
        expectedVersion: created.version,
        title: state.title,
        summary: state.summary ?? '',
        contentJson: state.contentJson,
        plainText: state.plainText,
        status: state.status,
        writingStatus: state.writingStatus,
        metadata: state.metadata,
      });
      return { id: saved.id, version: saved.version, updatedAt: saved.updatedAt.toISOString() };
    }
    // Llegados aquí el registro tiene id: o nació con uno del cliente o lo
    // trajo del servidor. Un registro sin id y con versión base es imposible.
    if (!record.remoteId) throw new Error('El registro local no tiene documento al que apuntar.');
    const current = await this.documents.get(record.projectId, record.remoteId);
    if(current.status==='TRASHED')throw new OfflineConflictError('El documento fue enviado a la papelera. No se restaurará mediante un guardado antiguo.');
    if (force && record.payload['resolutionBase'] !== current.version) throw new OfflineConflictError('El documento cambió después de la comparación. Vuelve a comparar.');
    const state = readPendingDocumentState(record, current);
    if (current.version !== record.baseVersion && documentIntentMatches(current,state)) {
      return {id:current.id,version:current.version,updatedAt:current.updatedAt.toISOString()};
    }
    if (!force && record.baseVersion !== null && current.version !== record.baseVersion) throw new OfflineConflictError('El documento tiene una versión más reciente en el servidor.');
    const saved = await this.documents.save({
      projectId: record.projectId,
      documentId: current.id,
      expectedVersion: current.version,
      title: state.title,
      summary: state.summary ?? '',
      contentJson: state.contentJson,
      plainText: state.plainText,
      status: state.status,
      writingStatus: state.writingStatus,
      metadata: state.metadata,
    });
    return { id: saved.id, version: saved.version, updatedAt: saved.updatedAt.toISOString() };
  }

  /**
   * Una ficha escrita sin conexión.
   *
   * Hay dos formas de llegar aquí y no se parecen. La moderna trae un
   * **parche**: lo que el escritor tocó y nada más, guardado por la ficha de
   * verdad. La antigua trae una nota suelta de la pantalla de borradores, con
   * su texto y su tipo. Se distinguen por el parche porque una nota nunca lo
   * tiene, y las dos tienen que seguir subiendo: en los dispositivos de la
   * gente hay borradores de los dos tipos esperando.
   */
  private async syncEntity(record: OfflineRecord, force: boolean): Promise<{ id: string; updatedAt: string }> {
    const patch = readRecord(record.payload['patch']);
    if (Object.keys(patch).length > 0) return this.syncEntityPatch(record, patch, force);

    const content = String(record.payload['content'] ?? ''); const typeKey = String(record.payload['entityType'] ?? 'CHARACTER').toUpperCase();
    if (!record.remoteId) {
      const type = await this.entities.ensureSystemType(record.projectId, typeKey);
      try {
        const created = await this.entities.create({ id:record.localId, projectId: record.projectId, entityTypeId: type.id, typeKey, name: record.title, summary: content, data: { offlineNotes: content } });
        return { id: created.id, updatedAt: created.serverRevision ?? created.updatedAt.toISOString() };
      } catch (error) {
        if (!alreadyCreated(error)) throw error;
        const current = await this.entities.get(record.projectId,record.localId);
        if (current.status !== 'TRASHED' && entityIntentMatches(current,{name:record.title,summary:content,data:{offlineNotes:content}})) return {id:current.id,updatedAt:current.serverRevision??current.updatedAt.toISOString()};
        throw new OfflineConflictError('La ficha antigua creada ya cambió en el servidor. Se conserva la copia local.');
      }
    }
    const current = await this.entities.get(record.projectId, record.remoteId);
    const revision = current.serverRevision ?? current.updatedAt.toISOString();
    if (current.status === 'TRASHED' || !force && (!record.serverUpdatedAt || revision !== record.serverUpdatedAt)
      || force && record.payload['resolutionBase'] !== revision) throw new OfflineConflictError('La ficha cambió en otro dispositivo. Elige qué versión conservar.');
    const saved = await this.entities.update(record.projectId, current.id, { name: record.title, summary: content, data: { ...current.data, offlineNotes: content } },revision);
    return { id: saved.id, updatedAt: saved.updatedAt.toISOString() };
  }

  /**
   * Sube el parche de una ficha.
   *
   * La ficha nacida sin red se crea **con el id que ya lleva**, igual que los
   * capítulos: así los enlaces y las menciones que el escritor escribió en el
   * avión siguen apuntando a donde apuntaban.
   */
  private async syncEntityPatch(
    record: OfflineRecord,
    patch: Record<string, unknown>,
    force: boolean,
  ): Promise<{ id: string; updatedAt: string }> {
    if (record.payload['isNew']) {
      const typeKey = String(patch['typeKey'] ?? 'CHARACTER').toUpperCase();
      const entityTypeId = readOptionalString(patch['entityTypeId'])
        ?? (await this.entities.ensureSystemType(record.projectId, typeKey)).id;
      try {
        const created = await this.entities.create({
          id: record.remoteId ?? record.localId,
          projectId: record.projectId,
          entityTypeId,
          typeKey,
          name: String(patch['name'] ?? record.title),
          subtitle: readOptionalString(patch['subtitle']) ?? undefined,
          summary: readOptionalString(patch['summary']) ?? undefined,
          aliases: Array.isArray(patch['aliases']) ? patch['aliases'].filter((value):value is string => typeof value === 'string') : undefined,
          isFavorite: typeof patch['isFavorite'] === 'boolean' ? patch['isFavorite'] : undefined,
          coverMediaId: readOptionalString(patch['coverMediaId']),
          data: { ...readRecord(patch['data']), createdOffline: true },
        });
        return { id: created.id, updatedAt: created.serverRevision ?? created.updatedAt.toISOString() };
      } catch (error) {
        // Si ya está creada es que un intento anterior llegó al servidor y se
        // cortó al confirmarlo. No es un fallo: se sigue como una edición.
        if (!alreadyCreated(error)) throw error;
      }
    }

    if (!record.remoteId) throw new Error('El registro local no tiene ficha a la que apuntar.');
    const current = await this.entities.get(record.projectId, record.remoteId);
    if (current.status === 'TRASHED') throw new OfflineConflictError('La ficha está en la papelera. Una edición antigua no la restaurará.');
    const revision = current.serverRevision ?? current.updatedAt.toISOString();
    if (force && record.payload['resolutionBase'] !== revision) throw new OfflineConflictError('La ficha cambió después de la comparación. Vuelve a comparar.');
    // A lost ACK can be accepted only when every intended value is already there.
    if (entityIntentMatches(current, patch)) return { id: current.id, updatedAt: revision };
    if (!force && (!record.serverUpdatedAt || revision !== record.serverUpdatedAt)) {
      throw new OfflineConflictError('La ficha cambió en otro dispositivo. Elige qué versión conservar.');
    }
    const saved = await this.entities.update(record.projectId, current.id, entityUpdateFrom(patch, current), revision);
    return { id: saved.id, updatedAt: saved.serverRevision ?? saved.updatedAt.toISOString() };
  }

  private looksOffline(error: unknown): boolean { const value = error instanceof Error ? error.message : String(error); return /fetch|network|offline|failed to connect/i.test(value); }
}

function entityIntentMatches(current: NarrativeEntity, patch: Record<string, unknown>): boolean {
  return Object.entries(patch).every(([key,value]) => {
    if (key === 'typeKey' || key === 'entityTypeId') return current[key] === value;
    if (key === 'data') return Object.entries(readRecord(value)).every(([field,entry]) => sameValue(entry,current.data[field]));
    return sameValue(value,(current as unknown as Record<string,unknown>)[key]);
  });
}

function documentIntentMatches(current:NarrativeDocument,state:PendingDocumentState):boolean {
  return current.title === state.title && (current.summary ?? '') === (state.summary ?? '')
    && current.plainText === state.plainText && current.status === state.status && current.writingStatus === state.writingStatus
    && sameValue(current.contentJson,state.contentJson) && sameValue(current.metadata,state.metadata);
}

function sameValue(a: unknown, b: unknown): boolean {
    if (Object.is(a,b)) return true;
    if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value,index) => sameValue(value,b[index]));
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const entries = Object.entries(a);
    return entries.length === Object.keys(b).length && entries.every(([key,value]) => sameValue(value,(b as Record<string,unknown>)[key]));
}

/**
 * Si el registro trae contenido estructurado utilizable.
 *
 * Se comprueba en vez de confiar: el payload viene de IndexedDB, donde puede
 * haber quedado un borrador antiguo de cuando solo se guardaba texto plano.
 * Ante la duda se reconstruye desde el texto, que es lo que hacía antes.
 */
function readOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function readRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** La fila ya existe: la clave duplicada es la del id que puso el cliente. */
function alreadyCreated(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null ? String((error as { code?: unknown }).code ?? '') : '';
  const message = error instanceof Error ? error.message : JSON.stringify(error ?? '');
  return code === '23505' || /duplicate key|already exists/iu.test(message);
}

/**
 * Del parche guardado a lo que acepta el repositorio.
 *
 * Se filtra campo a campo en vez de pasar el objeto entero porque el parche
 * viene de IndexedDB, donde pudo quedar cualquier cosa de una versión anterior.
 *
 * Los campos de ficha se **funden** con los del servidor: subir el objeto
 * entero borraría lo que otro dispositivo añadió mientras este escribía sin
 * red, que es exactamente el trabajo que un sistema offline tiene que proteger.
 */
function entityUpdateFrom(patch: Record<string, unknown>, current: NarrativeEntity): EntityUpdate {
  const update: EntityUpdate = {};
  if (typeof patch['name'] === 'string') update.name = patch['name'];
  if (typeof patch['subtitle'] === 'string') update.subtitle = patch['subtitle'];
  if (typeof patch['summary'] === 'string') update.summary = patch['summary'];
  if (typeof patch['isFavorite'] === 'boolean') update.isFavorite = patch['isFavorite'];
  if (Array.isArray(patch['aliases'])) {
    update.aliases = patch['aliases'].filter((alias): alias is string => typeof alias === 'string');
  }
  if (typeof patch['coverMediaId'] === 'string' || patch['coverMediaId'] === null) {
    update.coverMediaId = patch['coverMediaId'] as string | null;
  }
  if (patch['data'] !== undefined) update.data = { ...current.data, ...readRecord(patch['data']) };
  return update;
}
