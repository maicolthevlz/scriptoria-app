import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { SessionService } from '../../core/services';

import { OfflineLibraryService } from '../../domains/offline/offline-library.service';
import {
  CreateEntityInput,
  CreateEntityTypeInput,
  EntityPage,
  EntityTypeDefinition,
  NarrativeEntity,
} from '../../domains/entities/entity.models';
import {
  EntityGetOptions,
  EntityListQuery,
  EntityPatchOptions,
  EntityUpdate,
  EntityRepository,
} from '../repositories/entity.repository';
import { SupabaseEntityRepository } from './supabase-entity.repository';
import { canRetryLater, knownOffline } from './offline-save-policy';
import { newLocalId } from '../../domains/offline/local-id';
import { OfflineStoreService } from '../../domains/offline/offline-store.service';
import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { mayUseLocalAfter } from '../../core/data-access-failure';

/**
 * Las fichas, también sin conexión.
 *
 * Un capítulo sin sus personajes se puede leer, pero no se puede **escribir**:
 * a mitad de una escena hace falta comprobar el color de ojos de alguien o en
 * qué ciudad pasó lo del capítulo cuatro. Sin esto, el modo avión dejaba
 * abrir el manuscrito y se caía en cuanto el escritor consultaba algo.
 *
 * Igual que en documentos: las lecturas caen a la copia local cuando la red
 * falla y la refrescan cuando responde, y las escrituras que no salen se
 * quedan en el dispositivo con su parche y suben solas al volver la red.
 */
@Injectable({ providedIn: 'root' })
export class OfflineAwareEntityRepository extends EntityRepository {
  private readonly session = inject(SessionService);
  private readonly remote = inject(SupabaseEntityRepository);
  private readonly library = inject(OfflineLibraryService);
  private readonly drafts = inject(OfflineStoreService);
  private readonly sync = inject(SyncEngineService);

  override async list(query: EntityListQuery): Promise<EntityPage> {
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const owner = this.session.user()?.id;
      const cached = await this.library.readEntityList(query.projectId);
      const records = await this.drafts.list(query.projectId);
      if (!owner || this.session.user()?.id !== owner) throw new Error('La cuenta cambió durante la lectura local.');
      const byId = new Map((cached ?? []).map(entity => [entity.id, entity]));
      for (const record of records.filter(item => item.kind === 'ENTITY_SHEET' && item.remoteId)) {
        if (record.payload['deleted']) byId.delete(record.remoteId!);
        else if (record.payload['snapshot']) byId.set(record.remoteId!, localEntityVersion(record,byId.get(record.remoteId!) ?? null));
      }
      if (cached || byId.size) {
        const items = filterCached([...byId.values()], query);
        return { items, page: 0, pageSize: items.length, hasMore: false };
      }
    }
    // Sin red se contesta con el catálogo local y ya: esperar a que la
    // petición se dé por perdida dejaba la pantalla de personajes en blanco
    // varios segundos teniendo las fichas en el disco.
    if (knownOffline()) {
      const local = await this.library.readEntityList(query.projectId);
      if (local) return { items: filterCached(local, query), page: 0, pageSize: local.length, hasMore: false };
    }

    try {
      const page = await this.remote.list(query);
      // El catálogo completo manda: reemplaza. Un filtro por tipo —la pantalla
      // de personajes siempre lo lleva— se **suma** al catálogo que ya hubiera,
      // para no dejar los lugares fuera por haber mirado los personajes.
      if (isWholeProjectQuery(query)) {
        void this.library.remember(query.projectId, 'ENTITY_LIST', query.projectId, page.items);
      } else if (!query.search) {
        void this.library.mergeList(query.projectId, 'ENTITY_LIST', page.items);
      }
      return page;
    } catch (error) {
      if (!mayUseLocalAfter(error)) throw error;
      const cached = await this.library.readEntityList(query.projectId);
      if (!cached) throw error;
      return { items: filterCached(cached, query), page: 0, pageSize: cached.length, hasMore: false };
    }
  }

  override async get(projectId: string, entityId: string, options?: EntityGetOptions): Promise<NarrativeEntity> {
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const local = await this.localEntity(projectId, entityId);
      if (local) {
        if (options?.typeKey && local.typeKey !== options.typeKey) throw new Error('La ficha no pertenece a este tipo.');
        return local;
      }
    }
    if (knownOffline()) {
      const local = await this.library.readEntity(entityId);
      if (local?.projectId===projectId) return local;
    }

    try {
      const entity = await this.remote.get(projectId, entityId, options);
      void this.library.remember(projectId, 'ENTITY', entityId, entity);
      return entity;
    } catch (error) {
      if (!mayUseLocalAfter(error)) throw error;
      const cached = await this.library.readEntity(entityId);
      if (cached?.projectId!==projectId) throw error;
      return cached;
    }
  }

  /* ── Escrituras: directas, sin fingir ─────────────────────────────── */

  /**
   * Crear una ficha, con red o sin ella.
   *
   * Igual que un capítulo: el id lo pone el cliente, así que el personaje
   * existe con su identidad definitiva desde que se escribe su nombre. Sin red
   * queda en la copia local y en la cola.
   */
  override async create(input: CreateEntityInput): Promise<NarrativeEntity> {
    const id = input.id ?? newLocalId();
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const entity = optimisticEntity(id, input);
      return this.writeLocal(entity, { entityTypeId: input.entityTypeId, typeKey: input.typeKey,
        name: entity.name, aliases:entity.aliases, isFavorite:entity.isFavorite, subtitle: entity.subtitle, summary: entity.summary, coverMediaId: entity.coverMediaId, data: entity.data }, true);
    }
    try {
      const entity = await this.remote.create({ ...input, id });
      void this.library.remember(input.projectId, 'ENTITY', entity.id, entity);
      return entity;
    } catch (error) {
      if (!canRetryLater(error)) throw error;

      const entity = optimisticEntity(id, input);
      await this.library.remember(input.projectId, 'ENTITY', id, entity);
      await this.appendToCachedList(input.projectId, entity);
      await this.drafts.captureEntityWrite({
        projectId: input.projectId,
        entityId: id,
        name: entity.name,
        // El tipo viaja en el parche porque al subir hay que crear la ficha, y
        // sin él no habría manera de saber si es un personaje o un lugar.
        patch: {
          entityTypeId: entity.entityTypeId,
          typeKey: entity.typeKey,
          name: entity.name,
          subtitle: entity.subtitle ?? '',
          summary: entity.summary ?? '',
          data: entity.data,
        },
        isNew: true,
      });
      this.sync.kick();
      return entity;
    }
  }

  /**
   * Editar una ficha sin red.
   *
   * Se aplica sobre la copia local para que el escritor vea su cambio, y se
   * encola. Antes esto fallaba y punto: se podía leer un personaje en el avión
   * pero no corregirle una fecha.
   */
  override async update(projectId: string, entityId: string, changes: EntityUpdate): Promise<NarrativeEntity> {
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const owner = this.session.user()?.id;
      const cached = await this.localEntity(projectId, entityId);
      if (!cached) throw new Error('Descarga esta ficha antes de editarla sin conexión.');
      return this.writeLocal({ ...cached, ...changes, updatedAt: new Date() }, changes, false, owner);
    }
    try {
      const entity = await this.remote.update(projectId, entityId, changes);
      void this.library.remember(projectId, 'ENTITY', entityId, entity);
      return entity;
    } catch (error) {
      if (!canRetryLater(error)) throw error;

      const cached = await this.library.readEntity(entityId);
      if (!cached) throw error;

      const updated: NarrativeEntity = { ...cached, ...changes, updatedAt: new Date() };
      await this.library.remember(projectId, 'ENTITY', entityId, updated);
      await this.appendToCachedList(projectId, updated);
      await this.drafts.captureEntityWrite({
        projectId,
        entityId,
        name: updated.name,
        patch: changes as Record<string, unknown>,
        isNew: false,
      });
      this.sync.kick();
      return updated;
    }
  }

  /** Deja la ficha al día en el catálogo local, para que el listado la vea. */
  private async appendToCachedList(projectId: string, entity: NarrativeEntity,owner=this.session.user()?.id): Promise<void> {
    await this.library.mergeList(projectId, 'ENTITY_LIST', [entity],owner??null);
  }

  /**
   * Rellenar un campo de la ficha sin red.
   *
   * Es la escritura más frecuente de todas —cada campo del gestor de fichas
   * pasa por aquí— así que era la que más se notaba cuando fallaba: rellenar
   * la altura de un personaje en el metro devolvía un error.
   */
  override async patchData(
    projectId: string,
    entityId: string,
    patch: Record<string, unknown>,
    options?: EntityPatchOptions,
  ): Promise<NarrativeEntity> {
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const owner = this.session.user()?.id;
      const cached = await this.localEntity(projectId, entityId);
      if (!cached || options?.typeKey && options.typeKey !== cached.typeKey) throw new Error('La ficha descargada no está disponible para este tipo.');
      return this.writeLocal({ ...cached, data: { ...cached.data, ...patch }, updatedAt: new Date() }, { data: patch }, false, owner);
    }
    try {
      const entity = await this.remote.patchData(projectId, entityId, patch, options);
      void this.library.remember(projectId, 'ENTITY', entityId, entity);
      return entity;
    } catch (error) {
      if (!canRetryLater(error)) throw error;

      const cached = await this.library.readEntity(entityId);
      if (!cached) throw error;

      const updated: NarrativeEntity = { ...cached, data: { ...cached.data, ...patch }, updatedAt: new Date() };
      await this.library.remember(projectId, 'ENTITY', entityId, updated);
      await this.appendToCachedList(projectId, updated);
      await this.drafts.captureEntityWrite({
        projectId,
        entityId,
        name: updated.name,
        patch: { data: updated.data },
        isNew: false,
      });
      this.sync.kick();
      return updated;
    }
  }

  /**
   * A la papelera, con red o sin ella.
   *
   * Sin conexión queda una lápida en la cola. Un borrado que no se propaga es
   * peor que uno que falla: el escritor lo da por hecho y el personaje
   * reaparece en el siguiente dispositivo.
   */
  override async moveToTrash(projectId: string, entityId: string): Promise<void> {
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const owner = this.session.user()?.id;
      const cached = await this.localEntity(projectId, entityId);
      if (!cached) throw new Error('Descarga esta ficha antes de enviarla a la papelera sin conexión.');
      if (!owner || this.session.user()?.id !== owner) throw new Error('La cuenta cambió antes de guardar el borrado local.');
      await this.drafts.captureDelete({ projectId, remoteId: entityId, kind: 'ENTITY_SHEET', title: cached.name,
        serverUpdatedAt: cached.serverRevision ?? null, snapshot: { snapshot: cached } });
      this.sync.kick();
      await this.forgetCached(projectId, entityId);
      return;
    }
    try {
      await this.remote.moveToTrash(projectId, entityId);
      await this.forgetCached(projectId, entityId);
    } catch (error) {
      if (!canRetryLater(error)) throw error;
      const cached = await this.library.readEntity(entityId);
      await this.drafts.captureDelete({
        projectId,
        remoteId: entityId,
        kind: 'ENTITY_SHEET',
        title: cached?.name ?? 'Ficha',
      });
      await this.forgetCached(projectId, entityId);
      this.sync.kick();
    }
  }

  /** Saca la ficha del catálogo local: borrada aquí es borrada en pantalla. */
  private async forgetCached(projectId: string, entityId: string): Promise<void> {
    await this.library.forgetFromList(projectId, 'ENTITY_LIST', entityId);
  }

  override async restore(projectId: string, entityId: string): Promise<void> {
    await this.remote.restore(projectId, entityId);
    if (Capacitor.getPlatform() === 'android') {
      const record = (await this.drafts.list(projectId)).find(item => item.kind === 'ENTITY_SHEET' && item.remoteId === entityId);
      if (record?.payload['deleted'] && record.syncState === 'SYNCED') await this.drafts.remove(record.localId, record);
      await this.library.remember(projectId, 'ENTITY', entityId, await this.remote.get(projectId, entityId));
    }
  }

  /**
   * Los tipos, también de la copia local.
   *
   * Parece un detalle y no lo es: la pantalla de personajes resuelve su tipo
   * **antes** de listar nada, así que sin esto se caía entera sin red aunque
   * las fichas estuvieran descargadas. Se vio probando el listado, no la ficha.
   */
  override async listTypes(projectId: string): Promise<EntityTypeDefinition[]> {
    if (knownOffline() || Capacitor.getPlatform() === 'android') {
      const local = await this.library.readEntityTypes(projectId);
      if (local) return local;
    }

    try {
      const types = await this.remote.listTypes(projectId);
      void this.library.remember(projectId, 'ENTITY_TYPES', projectId, types);
      return types;
    } catch (error) {
      if (!mayUseLocalAfter(error)) throw error;
      const cached = await this.library.readEntityTypes(projectId);
      if (!cached) throw error;
      return cached;
    }
  }

  override createType(input: CreateEntityTypeInput): Promise<EntityTypeDefinition> {
    return this.remote.createType(input);
  }

  /**
   * El tipo de siempre, sin pedirlo al servidor si ya se conoce.
   *
   * «Asegurar» un tipo que existe desde que se creó la obra no debería
   * necesitar red. Sin esto, crear un personaje sin conexión fallaba antes
   * incluso de intentarlo, en el paso de averiguar que un personaje es un
   * personaje.
   */
  override async ensureSystemType(projectId: string, typeKey: string): Promise<EntityTypeDefinition> {
    if (Capacitor.getPlatform() === 'android' || knownOffline()) {
      const cached = (await this.library.readEntityTypes(projectId))?.find(type => type.typeKey === typeKey);
      if (cached) return cached;
    }
    try {
      return await this.remote.ensureSystemType(projectId, typeKey);
    } catch (error) {
      if (!mayUseLocalAfter(error)) throw error;
      const cached = (await this.library.readEntityTypes(projectId))?.find(type => type.typeKey === typeKey);
      if (!cached) throw error;
      return cached;
    }
  }
  private async localEntity(projectId: string, entityId: string): Promise<NarrativeEntity | null> {
    const owner = this.session.user()?.id;
    const record = (await this.drafts.list(projectId)).find(item => item.kind === 'ENTITY_SHEET' && item.remoteId === entityId);
    if (record?.payload['deleted']) throw new Error('La ficha está en la papelera de este dispositivo.');
    const cached = await this.library.readEntity(entityId);
    const value = record && record.payload['snapshot'] ? localEntityVersion(record,cached) : cached;
    if (!owner || this.session.user()?.id !== owner) throw new Error('La cuenta cambió durante la lectura local.');
    return value?.projectId === projectId ? reviveEntity(value) : null;
  }

  private async writeLocal(entity: NarrativeEntity, patch: Record<string, unknown>, isNew: boolean, owner = this.session.user()?.id): Promise<NarrativeEntity> {
    if (!owner || owner !== this.session.user()?.id) throw new Error('La cuenta cambió. No se reasignará la ficha a otra cuenta.');
    // The outbox/snapshot commit is mandatory. Updating the disposable cache is secondary.
    const record = await this.drafts.captureEntityWrite({ projectId: entity.projectId, entityId: entity.id, name: entity.name,
      patch: structuredClone(patch), isNew, serverUpdatedAt: entity.serverRevision ?? null,
      snapshot: structuredClone(entity) as unknown as Record<string, unknown> });
    if (owner !== this.session.user()?.id) throw new Error('La cuenta cambió después de guardar la ficha localmente.');
    this.sync.kick();
    void this.sync.watch(entity.projectId).catch(() => {});
    const canonical = reviveEntity(record.payload['snapshot'] as NarrativeEntity);
    await this.library.remember(entity.projectId, 'ENTITY', entity.id, canonical,owner);
    await this.appendToCachedList(entity.projectId, canonical,owner);
    return canonical;
  }
}

function reviveEntity(entity: NarrativeEntity): NarrativeEntity {
  return { ...entity, createdAt: new Date(entity.createdAt), updatedAt: new Date(entity.updatedAt) };
}

function localEntityVersion(record: import('../../domains/offline/offline.models').OfflineRecord, cached: NarrativeEntity | null): NarrativeEntity {
  const snapshot = record.payload['snapshot'] as NarrativeEntity;
  if (record.syncState !== 'SYNCED' || !cached?.serverRevision) return reviveEntity(snapshot);
  const localRevision = record.serverUpdatedAt ?? snapshot.serverRevision;
  if (!localRevision) return reviveEntity(cached);
  const delta = Date.parse(cached.serverRevision) - Date.parse(localRevision);
  const fraction = (value:string) => (value.match(/\.(\d+)/)?.[1] ?? '').padEnd(9,'0').slice(0,9);
  return reviveEntity(delta > 0 || delta === 0 && fraction(cached.serverRevision) >= fraction(localRevision) ? cached : snapshot);
}

/** Una ficha recién creada aquí, con la forma que espera el resto de la app. */
function optimisticEntity(id: string, input: CreateEntityInput): NarrativeEntity {
  const now = new Date();
  return {
    id,
    projectId: input.projectId,
    entityTypeId: input.entityTypeId,
    typeKey: input.typeKey,
    name: input.name.trim(),
    aliases: input.aliases ?? [],
    slug: null,
    subtitle: input.subtitle?.trim() || null,
    summary: input.summary?.trim() || null,
    status: 'ACTIVE',
    coverMediaId: input.coverMediaId ?? null,
    // Al final del catálogo: es donde la pondría el servidor y es donde el
    // escritor espera ver lo que acaba de crear.
    sortOrder: Number.MAX_SAFE_INTEGER,
    data: input.data ?? {},
    isFavorite: input.isFavorite ?? false,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };
}

/** El catálogo entero: sin tipo, sin búsqueda, sin favoritos y primera página. */
function isWholeProjectQuery(query: EntityListQuery): boolean {
  return !query.typeKey && !query.search && !query.favoritesOnly && !query.page;
}

/**
 * Aplica sobre la copia local los filtros que el servidor habría aplicado.
 *
 * Sin esto, la página de personajes sin red enseñaría también los lugares y
 * los objetos: se pidió una cosa y se devolvería otra, que es peor que un
 * error honesto.
 */
function filterCached(entities: readonly NarrativeEntity[], query: EntityListQuery): NarrativeEntity[] {
  const search = query.search?.trim().toLowerCase() ?? '';
  return entities.filter(entity => {
    const status = query.status ?? (query.includeArchived ? undefined : 'ACTIVE');
    if (status ? entity.status !== status : entity.status === 'TRASHED') return false;
    if (query.typeKey && entity.typeKey !== query.typeKey) return false;
    if (query.favoritesOnly && !entity.isFavorite) return false;
    if (search && !entity.name.toLowerCase().includes(search)) return false;
    return true;
  });
}
