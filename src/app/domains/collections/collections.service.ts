import {uiText} from '../../shared/i18n/ui-locale';
import { Injectable, signal, computed } from '@angular/core';

import { ProjectRepository, ProjectSummary, SessionService } from '../../core/services';
import type { ProjectCollection } from './collections.models';
import {
  applySingleCollection,
  defaultCollection,
  loadCollections,
  moveProjectInList,
  sanitizeCollection,
  sanitizeName,
  saveCollections,
} from './collections.models';

type LibraryState = 'idle' | 'loading' | 'error';

/**
 * Colecciones de la Biblioteca.
 *
 * Solo orquesta estado local: la única lectura ajena es
 * `ProjectRepository.listPage` (la misma que usa Biblioteca) para resolver
 * títulos/portadas y ofrecer el selector. No escribe en ningún otro
 * dominio: añadir/quitar solo toca `projectIds` propios.
 */
@Injectable({ providedIn: 'root' })
export class CollectionsService {
  readonly collections = signal<ProjectCollection[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly library = signal<ProjectSummary[]>([]);
  readonly libraryState = signal<LibraryState>('idle');
  readonly libraryError = signal('');
  /** Aviso transitorio cuando un proyecto cambia de colección (regla 1×1). */
  readonly moveNotice = signal<string | null>(null);

  readonly selected = computed(() =>
    this.selectedId() ? this.collections().find(c => c.id === this.selectedId()) ?? null : null,
  );

  readonly totalProjects = computed(() =>
    new Set(this.collections().flatMap(c => c.projectIds)).size,
  );

  /**
   * Inyección por constructor (patrón del dominio): permite `new` con dobles
   * en specs sin TestBed. La carga es explícita (`reload` / `loadLibrary`)
   * desde las páginas, no un effect oculto.
   */
  constructor(
    private readonly session: SessionService,
    private readonly projects: ProjectRepository,
  ) {
    this.reload();
  }

  reload(): void {
    this.readStored(this.session.user()?.id ?? null);
  }

  /* ─── CRUD ───────────────────────────────────────────── */

  create(name: string, color: string, icon: string): ProjectCollection | null {
    const cleanName = sanitizeName(name);
    if (!cleanName) return null;
    const collection = sanitizeCollection({
      ...defaultCollection(cleanName),
      userId: this.session.user()?.id ?? undefined,
      color,
      icon,
    });
    if (!collection) return null;
    this.collections.update(items => [...items, collection]);
    this.persist();
    this.selectedId.set(collection.id);
    return collection;
  }

  rename(id: string, name: string): void {
    const cleanName = sanitizeName(name);
    if (!cleanName) return;
    this.collections.update(items => items.map(item =>
      item.id === id ? { ...item, name: cleanName, updatedAt: new Date().toISOString() } : item,
    ));
    this.persist();
  }

  restyle(id: string, color: string, icon: string): void {
    this.collections.update(items => items.map(item =>
      item.id === id ? { ...sanitizeCollection({ ...item, color, icon })!, updatedAt: new Date().toISOString() } : item,
    ));
    this.persist();
  }

  remove(id: string): void {
    this.collections.update(items => items.filter(item => item.id !== id));
    this.persist();
    if (this.selectedId() === id) this.selectedId.set(null);
  }

  /* ─── MEMBERSHIP (solo referencias propias) ──────────── */

  /**
   * V1: un proyecto vive como máximo en una colección. Añadirlo a otra lo
   * mueve (nunca lo duplica) y deja un aviso indicando de dónde salió.
   */
  addProject(collectionId: string, projectId: string): void {
    const target = this.collections().find(c => c.id === collectionId);
    if (!target || target.projectIds.includes(projectId)) return;
    const { collections, movedFromId } = applySingleCollection(this.collections(), collectionId, projectId);
    this.collections.set(collections);
    this.persist();
    if (movedFromId) {
      const from = collections.find(c => c.id === movedFromId)?.name ?? 'otra colección';
      const title = this.library().find(p => p.id === projectId)?.title ?? 'El proyecto';
      this.moveNotice.set(uiText("{p0} se movió de «{p1}» a «{p2}».", {p0: (title), p1: (from), p2: (target.name)}));
    } else {
      this.moveNotice.set(null);
    }
  }

  /** Reordena dentro de la colección y persiste el orden. */
  moveProject(collectionId: string, projectId: string, direction: -1 | 1): void {
    this.collections.update(items => items.map(item => {
      if (item.id !== collectionId) return item;
      return {
        ...item,
        projectIds: moveProjectInList(item.projectIds, projectId, direction),
        updatedAt: new Date().toISOString(),
      };
    }));
    this.persist();
  }

  /** Quitar una referencia (rota o no) nunca toca el proyecto. */
  removeProject(collectionId: string, projectId: string): void {
    this.collections.update(items => items.map(item => {
      if (item.id !== collectionId) return item;
      return {
        ...item,
        projectIds: item.projectIds.filter(id => id !== projectId),
        updatedAt: new Date().toISOString(),
      };
    }));
    this.persist();
  }

  /** Resuelve miembros contra la biblioteca cargada; `null` = ya no disponible. */
  membersOf(collection: ProjectCollection): { id: string; project: ProjectSummary | null }[] {
    const byId = new Map(this.library().map(p => [p.id, p]));
    return collection.projectIds.map(id => ({ id, project: byId.get(id) ?? null }));
  }

  /* ─── LIBRARY (solo lectura) ─────────────────────────── */

  async loadLibrary(): Promise<void> {
    if (this.libraryState() === 'loading') return;
    this.libraryState.set('loading');
    this.libraryError.set('');
    try {
      const items: ProjectSummary[] = [];
      let page = 0;
      for (;;) {
        const result = await this.projects.listPage(
          { status: 'ACTIVE', sort: 'NAME' },
          { page, pageSize: 100 },
        );
        items.push(...result.items);
        if (!result.hasMore || items.length >= 500) break;
        page += 1;
      }
      this.library.set(items);
      this.libraryState.set('idle');
    } catch {
      this.libraryState.set('error');
      this.libraryError.set(uiText("No fue posible leer tu biblioteca. Revisa la conexión."));
    }
  }

  /* ─── PRIVATE ────────────────────────────────────────── */

  private readStored(userId: string | null): void {
    this.collections.set(loadCollections(userId));
    const selected = this.selectedId();
    if (selected && !this.collections().some(c => c.id === selected)) this.selectedId.set(null);
  }

  private persist(): void {
    saveCollections(this.session.user()?.id ?? null, this.collections());
  }
}
