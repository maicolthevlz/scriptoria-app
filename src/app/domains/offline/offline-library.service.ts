import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';

import { ProjectRepository, SessionService } from '../../core/services';
import { SupabaseDocumentRepository } from '../../data/supabase/supabase-document.repository';
import { SupabaseEntityRepository } from '../../data/supabase/supabase-entity.repository';
import { SupabaseFieldDefinitionRepository } from '../../data/supabase/supabase-field-definition.repository';
import { EntityTypeDefinition, NarrativeEntity, FieldDefinition } from '../entities/entity.models';
import { NarrativeDocument } from '../documents/document.models';
import {
  LibraryEntry,
  LibraryKind,
  LibrarySummary,
  libraryKey,
  summarize,
  usable,
} from './offline-library';
import { OfflineLibraryStore } from './offline-library.store';

/** Tope por obra. Más allá, el navegador empieza a expulsar cachés enteras. */
const MAX_DOCUMENTS = 400;
/** Y de fichas. Una obra con más de mil personajes no cabe en una descarga. */
const MAX_ENTITIES = 1000;

export interface DownloadProgress {
  readonly projectId: string;
  readonly done: number;
  readonly total: number;
}

/**
 * Descargar una obra para leerla sin conexión.
 *
 * La descarga es explícita y con progreso visible porque puede tardar: una
 * novela de cuarenta capítulos son cuarenta lecturas. Enseñar el avance evita
 * la duda de si se quedó colgada, que es cuando la gente cierra la aplicación
 * a la mitad y se queda con media obra creyendo que tiene toda.
 *
 * Lo que **no** se descarga: imágenes y medios. Son el grueso del tamaño y no
 * hacen falta para seguir escribiendo. Prometerlo y llenar el disco sería peor
 * que no ofrecerlo.
 */
@Injectable({ providedIn: 'root' })
export class OfflineLibraryService {
  private readonly store = inject(OfflineLibraryStore);
  private readonly projects = inject(ProjectRepository);
  /**
   * El repositorio **concreto**, no el token `DocumentRepository`.
   *
   * Ese token lo decora `OfflineAwareDocumentRepository`, que a su vez usa
   * este servicio: pedirlo aquí cerraría un ciclo de dependencias. Y no es
   * solo por el ciclo — descargar una obra exige red por definición, así que
   * pasar por la capa que sabe leer de la caché no tendría sentido.
   */
  private readonly documents = inject(SupabaseDocumentRepository);
  /** Concreto por lo mismo que el de documentos: el token va decorado. */
  private readonly entities = inject(SupabaseEntityRepository);
  private readonly fields = inject(SupabaseFieldDefinitionRepository,{optional:true});
  private readonly session = inject(SessionService);

  readonly downloading = signal<DownloadProgress | null>(null);
  readonly error = signal('');
  /** Las obras que hay descargadas en este dispositivo, de esta cuenta. */
  readonly downloaded = signal<readonly LibrarySummary[]>([]);

  private userId(): string | null {
    return this.session.user()?.id ?? null;
  }

  /**
   * Baja la obra entera: la ficha, el índice y el contenido de cada documento.
   *
   * Devuelve cuántos documentos quedaron guardados. Si falla a mitad, lo ya
   * guardado se queda: media obra descargada es más útil que ninguna, y el
   * resumen dice cuántos capítulos hay de verdad.
   */
  async download(projectId: string): Promise<number> {
    const userId = this.userId();
    if (!userId) throw new Error('Inicia sesión para descargar una obra.');
    if (this.downloading()) return 0;

    this.error.set('');
    this.downloading.set({ projectId, done: 0, total: 1 });

    try {
      const workspace = await this.projects.get(projectId, {fresh:true});
      const assertOwner = () => { if (this.userId() !== userId) throw new Error('La cuenta cambió durante la descarga.'); };
      assertOwner();
      await this.store.put([this.entry(userId,projectId,'PROJECT',projectId,workspace),
        this.entry(userId,projectId,'DOWNLOAD_STATUS',projectId,{complete:false,state:'DOWNLOADING'})]);
      const items: NarrativeDocument[] = [];
      let moreDocuments = false;
      for (let index = 0; items.length < MAX_DOCUMENTS; index++) {
        const page = await this.documents.list({ projectId, page:index, pageSize:50 });
        assertOwner();
        items.push(...page.items.slice(0,MAX_DOCUMENTS-items.length));
        moreDocuments = page.hasMore;
        if (!page.hasMore || !page.items.length) break;
      }

      // Las fichas van en la misma descarga: un capítulo sin sus personajes se
      // puede leer, pero no se puede consultar mientras se escribe, que es
      // justo lo que se hace en un avión.
      const entities: NarrativeEntity[] = [];
      let partialEntities = false;
      try {
        for (let index = 0; entities.length < MAX_ENTITIES; index++) {
          const page = await this.entities.list({ projectId, status:'ACTIVE', page:index, pageSize:50 });
          assertOwner(); entities.push(...page.items.slice(0,MAX_ENTITIES-entities.length));
          partialEntities = page.hasMore;
          if (!page.hasMore || !page.items.length) break;
        }
      } catch { partialEntities = true; }

      // Los tipos de ficha van con ellas: la pantalla de personajes resuelve
      // primero su tipo y sin eso no llega ni a listar.
      let missingTypes = false;
      const types = await this.entities.listTypes(projectId).catch(() => { missingTypes = true; return []; });
      assertOwner();

      const entries: LibraryEntry[] = [
        this.entry(userId, projectId, 'PROJECT', projectId, workspace),
        this.entry(userId, projectId, 'DOCUMENT_LIST', projectId, items),
        this.entry(userId, projectId, 'ENTITY_LIST', projectId, entities),
        this.entry(userId, projectId, 'ENTITY_TYPES', projectId, types),
      ];
      let missingFields=false,fieldCount=0;
      for(const type of types){
        try{
          if(!this.fields)throw new Error('Field download unavailable');
          const definitions:FieldDefinition[]=[];let finished=false;
          // Advance by rows actually returned, rather than assuming the
          // backend's row cap. Empty next page proves completion.
          while(fieldCount+definitions.length<=10000){
            const page=await this.fields.listRemote({entityTypeId:type.id,includeHidden:true},{offset:definitions.length,limit:Math.min(100,10001-fieldCount-definitions.length)});
            assertOwner();if(!page.length){finished=true;break;}definitions.push(...page);
          }
          fieldCount+=definitions.length;
          if(!finished||definitions.some(field=>field.entityTypeId!==type.id)){missingFields=true;continue;}
          entries.push(this.entry(userId,projectId,'FIELD_DEFINITIONS',type.id,definitions));
        }catch{missingFields=true;}
      }
      // Las fichas ya vienen completas en el listado, así que no hace falta una
      // petición por cada una: se guardan de una vez.
      for (const entity of entities) {
        entries.push(this.entry(userId, projectId, 'ENTITY', entity.id, entity));
      }
      await this.store.put(entries);

      this.downloading.set({ projectId, done: 0, total: items.length });

      let done = 0;
      let stored = 0;
      for (const item of items) {
        try {
          const full = await this.documents.get(projectId, item.id);
          assertOwner();
          // Each piece commits independently: process termination does not lose
          // the successfully downloaded half of a large project.
          await this.store.put([this.entry(userId, projectId, 'DOCUMENT', item.id, full)]);
          stored++;
        } catch {
          // Un capítulo que falla no puede tumbar la descarga entera. Se queda
          // fuera y el resumen contará uno menos, que es la verdad.
        }
        done += 1;
        assertOwner();
        this.downloading.set({ projectId, done, total: items.length });
      }

      const complete = !moreDocuments && !partialEntities && !missingTypes && !missingFields && stored === items.length;
      await this.store.put([this.entry(userId,projectId,'DOWNLOAD_STATUS',projectId,
        {complete,state:complete?'COMPLETE':'PARTIAL',documents:stored,expectedDocuments:items.length,limited:moreDocuments||partialEntities,missingFields})]);
      await this.refresh();
      if (!complete) this.error.set(uiText("Descarga parcial: algunas piezas no están disponibles. Actualiza la copia antes de depender de ella sin conexión."));
      return stored;
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No fue posible descargar la obra.');
      throw error;
    } finally {
      this.downloading.set(null);
    }
  }

  /** Guarda una pieza suelta. Lo usa la lectura para refrescar lo que ya hay. */
  async remember(projectId: string, kind: LibraryKind, id: string, payload: unknown,expectedOwner=this.userId()): Promise<void> {
    const userId = this.userId();
    if (!userId||userId!==expectedOwner) return;
    try {
      await this.store.put([this.entry(userId, projectId, kind, id, payload)]);
    } catch {
      // Sin espacio o sin IndexedDB. Refrescar la copia es un extra: que falle
      // no puede estropear una lectura que ya salió bien.
    }
  }

  async rememberDurably(projectId: string, kind: LibraryKind, id: string, payload: unknown): Promise<void> {
    const userId = this.userId();
    if (!userId) throw new Error('Inicia sesión para confirmar la copia local.');
    const entries = [this.entry(userId,projectId,kind,id,payload)];
    if (kind === 'ENTITY' || kind === 'DOCUMENT') {
      const listKind = kind === 'ENTITY' ? 'ENTITY_LIST' : 'DOCUMENT_LIST';
      const cached = await this.store.get(userId,listKind,projectId);
      if (Array.isArray(cached?.payload)) {
        const items = cached.payload.filter((item: {id?:string}) => item.id !== id);
        items.push(payload);
        entries.push(this.entry(userId,projectId,listKind,projectId,items));
      }
    }
    await this.store.put(entries);
    if (this.userId() !== userId) throw new Error('La cuenta cambió durante el guardado local.');
  }

  /**
   * Suma unas piezas al índice local sin borrar las que no venían.
   *
   * Las pantallas piden listas **filtradas** —solo capítulos, solo personajes—
   * y guardar una de ésas como «el índice» dejaría media obra invisible sin
   * red. Guardar únicamente el índice completo tampoco sirve: hay quien nunca
   * lo pide, porque la pantalla de capítulos filtra siempre.
   *
   * Así que se funden: lo que llega se actualiza y lo que no venía se queda.
   * Nunca se pierde nada por haber mirado una pestaña en vez de otra.
   */
  async mergeList<T extends { id: string }>(
    projectId: string,
    kind: Extract<LibraryKind, 'DOCUMENT_LIST' | 'ENTITY_LIST'>,
    items: readonly T[],
    expectedOwner=this.userId(),
  ): Promise<void> {
    if (!expectedOwner||this.userId()!==expectedOwner) return;
    const current = (await this.read(kind, projectId) as T[] | null) ?? [];
    const byId = new Map(current.map(item => [item.id, item]));
    for (const item of items) byId.set(item.id, item);
    await this.remember(projectId, kind, projectId, [...byId.values()],expectedOwner);
  }

  /** Saca una pieza del índice local: borrada aquí es borrada en pantalla. */
  async forgetFromList(
    projectId: string,
    kind: Extract<LibraryKind, 'DOCUMENT_LIST' | 'ENTITY_LIST'>,
    id: string,
  ): Promise<void> {
    if (!this.userId()) return;
    const current = await this.read(kind, projectId) as { id: string }[] | null;
    if (!current) return;
    await this.remember(projectId, kind, projectId, current.filter(item => item.id !== id));
  }

  async readProject(projectId: string): Promise<unknown | null> {
    return this.read('PROJECT', projectId);
  }

  async readDocumentList(projectId: string): Promise<NarrativeDocument[] | null> {
    return await this.read('DOCUMENT_LIST', projectId) as NarrativeDocument[] | null;
  }

  async readDocument(documentId: string): Promise<NarrativeDocument | null> {
    return await this.read('DOCUMENT', documentId) as NarrativeDocument | null;
  }

  async readEntityList(projectId: string): Promise<NarrativeEntity[] | null> {
    return await this.read('ENTITY_LIST', projectId) as NarrativeEntity[] | null;
  }

  async readEntityTypes(projectId: string): Promise<EntityTypeDefinition[] | null> {
    return await this.read('ENTITY_TYPES', projectId) as EntityTypeDefinition[] | null;
  }

  async readEntity(entityId: string): Promise<NarrativeEntity | null> {
    return await this.read('ENTITY', entityId) as NarrativeEntity | null;
  }

  async has(projectId: string): Promise<boolean> {
    return (await this.read('PROJECT', projectId)) !== null;
  }

  /** Retira la copia local de una obra. No toca nada del servidor. */
  async remove(projectId: string): Promise<void> {
    const userId = this.userId();
    if (!userId) return;
    await this.store.removeProject(userId, projectId);
    await this.refresh();
  }

  /** Recalcula la lista de obras descargadas. */
  async refresh(): Promise<void> {
    const userId = this.userId();
    if (!userId) {
      this.downloaded.set([]);
      return;
    }

    try {
      const entries = await this.store.listByUser(userId);
      if (this.userId() !== userId) { this.downloaded.set([]); return; }
      const projectIds = [...new Set(entries.map(entry => entry.projectId))];
      this.downloaded.set(projectIds.map(projectId => summarize(
        entries,
        projectId,
        this.titleOf(entries, projectId),
      )));
    } catch {
      this.downloaded.set([]);
    }
  }

  private async read(kind: LibraryKind, id: string): Promise<unknown | null> {
    const userId = this.userId();
    if (!userId) return null;
    try {
      const entry = await this.store.get(userId, kind, id);
      // `usable` vuelve a comprobar el dueño aunque la clave ya lo lleve: la
      // barrera va donde se lee, no donde se confía.
      return this.userId() === userId && usable(entry, userId) ? entry!.payload : null;
    } catch (error) {
      if (Capacitor.getPlatform() === 'android') throw error;
      return null;
    }
  }

  private titleOf(entries: readonly LibraryEntry[], projectId: string): string {
    const project = entries.find(entry => entry.kind === 'PROJECT' && entry.projectId === projectId);
    // Se aceptan las dos formas guardadas: el conjunto `{ project, modules }`
    // que escriben la descarga y el repositorio, y el proyecto suelto de las
    // copias hechas antes de unificarlo.
    const payload = project?.payload as { title?: unknown; project?: { title?: unknown } } | undefined;
    const title = payload?.project?.title ?? payload?.title;
    return typeof title === 'string' && title.trim() ? title : 'Obra sin título';
  }

  private entry(
    userId: string,
    projectId: string,
    kind: LibraryKind,
    id: string,
    payload: unknown,
  ): LibraryEntry {
    return {
      key: libraryKey(userId, kind, id),
      userId,
      projectId,
      kind,
      id,
      payload,
      cachedAt: new Date().toISOString(),
    };
  }
}
