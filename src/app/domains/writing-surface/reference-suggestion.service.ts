import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { SessionService } from '../../core/services';

import { EntityRepository, MAX_ENTITY_PAGE_SIZE } from '../../data/repositories/entity.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { NarrativeEntity } from '../entities/entity.models';
import { resolvePortraitByEntity } from '../media/media.models';
import { ProjectTagRepository } from '../../data/repositories/project-tag.repository';
import {
  ACTIVE_REFERENCE_KINDS,
  ProjectTag,
  ReferenceCandidate,
  ReferenceKind,
  foldForSearch,
  kindForTypeKey,
  rankCandidates,
  typeKeyForKind,
} from './writing-surface.models';

/**
 * Feeds the `@` and `#` menus.
 *
 * The rule from the brief is explicit: no Supabase query per keystroke. This
 * service satisfies it structurally rather than by debouncing — the project's
 * referenceable entities are fetched **once per project** and every subsequent
 * keystroke filters that array in memory. A writer on a phone typing `@María`
 * makes zero network requests after the catalogue is warm.
 *
 * The catalogue is capped at one page per kind. Past that the tail is not held
 * in memory and the menu falls back to a debounced server search, so a project
 * with hundreds of places still behaves.
 */
const CATALOGUE_PAGE_SIZE = MAX_ENTITY_PAGE_SIZE;

/** Long enough to swallow a burst of typing, short enough to feel instant. */
const REMOTE_DEBOUNCE_MS = 220;

interface ProjectCatalogue {
  readonly candidates: readonly ReferenceCandidate[];
  /** True when the project has more entities than we hold in memory. */
  readonly truncated: boolean;
  readonly typeKeys: readonly string[];
}

@Injectable({ providedIn: 'root' })
export class ReferenceSuggestionService {
  private readonly entities = inject(EntityRepository);
  private readonly media = inject(MediaRepository);
  private readonly tags = inject(ProjectTagRepository);
  private readonly sessions = inject(SessionService);
  private generation = 0;
  private owner: string|null = null;
  private readonly revisions = new Map<string,number>();
  private readonly usage = new Map<string,Map<string,{recentOrder:number;usageCount:number}>>();
  private sequence = 0;
  constructor(){
    inject(DestroyRef).onDestroy(this.sessions.onUserChange(()=>this.ensureOwner()));
  }
  private ensureOwner():void {
    const owner=this.sessions.user()?.id??null;
    if(owner===this.owner)return;
    this.owner=owner;this.generation++;this.cancelRemote();
    this.catalogues.clear();this.inFlight.clear();this.tagCache.clear();this.revisions.clear();this.usage.clear();this.loading.set(false);
  }
  /** Complete warm sample, unlike the eight-row presentation menu. */
  getCachedCandidates(projectId:string):readonly ReferenceCandidate[] {
    this.ensureOwner();return this.catalogues.get(projectId)?.candidates??[];
  }
  catalogueIsPartial(projectId:string):boolean {this.ensureOwner();return this.catalogues.get(projectId)?.truncated??true;}
  rememberUsage(projectId:string,entityId:string):void {
    this.ensureOwner();const usage=this.usage.get(projectId)??new Map();
    const previous=usage.get(entityId);usage.set(entityId,{recentOrder:++this.sequence,usageCount:(previous?.usageCount??0)+1});
    if(usage.size>200)usage.delete(usage.keys().next().value!);
    this.usage.set(projectId,usage);
  }

  /** Warm state for the menu, so it can render before the catalogue lands. */
  readonly loading = signal(false);

  private readonly catalogues = new Map<string, ProjectCatalogue>();
  private readonly inFlight = new Map<string, Promise<ProjectCatalogue>>();
  private readonly tagCache = new Map<string, ProjectTag[]>();
  private remoteTimer?: ReturnType<typeof setTimeout>;

  /**
   * Called when a chapter opens. Failure is intentionally silent: the editor
   * must open even if the catalogue does not.
   */
  async warm(projectId: string): Promise<void> {
    try {
      await this.catalogue(projectId);
    } catch {
      // The menu will show "sin resultados" and retry on the next open.
    }
  }

  /** Drops a project's cache after a rename/create so the menu is not stale. */
  invalidate(projectId: string): void {
    this.ensureOwner();this.revisions.set(projectId,(this.revisions.get(projectId)??0)+1);
    this.catalogues.delete(projectId);
    this.inFlight.delete(projectId);
    this.tagCache.delete(projectId);
  }

  /**
   * Synchronous, allocation-light filter over the warm catalogue.
   *
   * Returns null when the catalogue is not loaded yet, which the menu renders
   * as a loading row rather than as an empty result.
   */
  suggest(projectId: string, query: string, kinds = ACTIVE_REFERENCE_KINDS): ReferenceCandidate[] | null {
    this.ensureOwner();
    const catalogue = this.catalogues.get(projectId);
    if (!catalogue) {
      void this.catalogue(projectId).catch(()=>{});
      return null;
    }
    const allowed = new Set<ReferenceKind>(kinds);
    const scoped = catalogue.candidates.filter(candidate => allowed.has(candidate.kind));
    return rankCandidates(scoped.map(candidate=>({...candidate,...this.usage.get(projectId)?.get(candidate.entityId)})), query);
  }

  /**
   * Server-side search, used only when the in-memory catalogue is truncated
   * and the local filter came back empty. Debounced, and the caller receives
   * results through the callback so a stale response cannot overwrite a newer
   * query.
   */
  searchRemote(
    projectId: string,
    query: string,
    kinds: readonly ReferenceKind[],
    onResult: (candidates: ReferenceCandidate[]) => void,
  ): void {
    this.ensureOwner();const generation=this.generation,revision=this.revisions.get(projectId)??0;
    clearTimeout(this.remoteTimer);
    const catalogue = this.catalogues.get(projectId);
    if (!catalogue?.truncated || query.trim().length < 2) return;

    this.remoteTimer = setTimeout(async () => {
      try {
        const results = await Promise.all(
          catalogue.typeKeys.filter(typeKey=>kinds.includes(kindForTypeKey(typeKey))).map(typeKey => this.entities.list({
            projectId,
            typeKey,
            search: query.trim(),
            status: 'ACTIVE',
            pageSize: 10,
          })),
        );
        if(generation!==this.generation||revision!==(this.revisions.get(projectId)??0))return;
        onResult(results.flatMap(page => page.items.map(item => ({
          entityId: item.id,
          name: item.name,
          aliases:item.aliases,
          kind: kindForTypeKey(item.typeKey),
          typeKey: item.typeKey,
          summary: item.summary ?? '',
          thumbnailUrl: null,
        }))));
      } catch {
        if(generation===this.generation&&revision===(this.revisions.get(projectId)??0))onResult([]);
      }
    }, REMOTE_DEBOUNCE_MS);
  }

  cancelRemote(): void {
    clearTimeout(this.remoteTimer);
  }

  /* ── `#` tags ──────────────────────────────────────────────────── */

  async warmTags(projectId: string): Promise<void> {
    this.ensureOwner();const generation=this.generation,revision=this.revisions.get(projectId)??0;
    if (this.tagCache.has(projectId)) return;
    try {
      const tags=await this.tags.list(projectId);
      if(generation===this.generation&&revision===(this.revisions.get(projectId)??0))this.tagCache.set(projectId,[...tags]);
    } catch {
      // A failed/offline lookup is not an authoritative empty catalogue.
    }
  }

  suggestTags(projectId: string, query: string): ProjectTag[] {
    this.ensureOwner();
    const folded = foldForSearch(query.trim());
    const all = this.tagCache.get(projectId) ?? [];
    if (!folded) return all.slice(0, 8);
    return all.filter(tag => tag.slug.startsWith(folded) || foldForSearch(tag.label).includes(folded))
      .slice(0, 8);
  }

  /** Adds a freshly created tag to the cache without a round trip. */
  rememberTag(projectId: string, tag: ProjectTag): void {
    this.ensureOwner();
    const existing = this.tagCache.get(projectId) ?? [];
    if (existing.some(item => item.slug === tag.slug)) return;
    this.tagCache.set(projectId, [...existing, tag]);
  }

  /* ── Catalogue loading ─────────────────────────────────────────── */

  private catalogue(projectId: string): Promise<ProjectCatalogue> {
    this.ensureOwner();const generation=this.generation,revision=this.revisions.get(projectId)??0;
    const cached = this.catalogues.get(projectId);
    if (cached) return Promise.resolve(cached);

    // Two chapters opening at once must not both fetch.
    const pending = this.inFlight.get(projectId);
    if (pending) return pending;

    const request = this.load(projectId)
      .then(catalogue => {
        if(generation===this.generation&&revision===(this.revisions.get(projectId)??0))this.catalogues.set(projectId, catalogue);
        return catalogue;
      })
      .finally(() => {
        if(this.inFlight.get(projectId)===request)this.inFlight.delete(projectId);
        this.loading.set(this.inFlight.size>0);
      });

    this.loading.set(true);
    this.inFlight.set(projectId, request);
    return request;
  }

  private async load(projectId: string): Promise<ProjectCatalogue> {
    const generation=this.generation,revision=this.revisions.get(projectId)??0;
    let typeKeys=ACTIVE_REFERENCE_KINDS.map(typeKeyForKind),typesPartial=false;
    try{
      const types=await this.entities.listTypes(projectId);
      if(types.length){typeKeys=types.filter(type=>type.isEnabled).slice(0,24).map(type=>type.typeKey);typesPartial=types.filter(type=>type.isEnabled).length>24;}
    }catch{typesPartial=true;}
    // Bound read concurrency and memory; missing tail is marked partial and
    // remains searchable rather than pretending the whole universe was loaded.
    const pages=[];
    for(let from=0;from<typeKeys.length;from+=4){const batch=await Promise.allSettled(
      typeKeys.slice(from,from+4).map(typeKey => this.entities.list({
        projectId,
        typeKey,
        status: 'ACTIVE',
        pageSize: CATALOGUE_PAGE_SIZE,
      })),
    );typesPartial=typesPartial||batch.some(page=>page.status==='rejected');pages.push(...batch.flatMap(page=>page.status==='fulfilled'?[page.value]:[]));}

    const entities = pages.flatMap(page => page.items);
    const candidates: ReferenceCandidate[] = entities.map(item => ({
      entityId: item.id,
      name: item.name,
      aliases: item.aliases,
      kind: kindForTypeKey(item.typeKey),
      typeKey: item.typeKey,
      summary: item.summary ?? '',
      thumbnailUrl: null,
    }));

    // Decorative media must not delay text completion. Metadata is available
    // immediately; the existing batched portrait resolver enriches it later.
    if(generation===this.generation&&revision===(this.revisions.get(projectId)??0))void this.attachThumbnails(projectId,entities,candidates).then(portraits=>{
      const current=this.catalogues.get(projectId);
      if(current&&generation===this.generation&&revision===(this.revisions.get(projectId)??0))this.catalogues.set(projectId,{...current,candidates:portraits});
    });
    return {candidates,truncated:typesPartial||pages.some(page=>page.hasMore),typeKeys};
  }

  /**
   * One batched media read for the whole catalogue, resolved through the same
   * cover-then-first-asset rule the character and worldbuilding lists use.
   *
   * Thumbnails are a nicety — if the media read fails or is slow, the menu
   * still opens with type glyphs. It must never gate the reference feature.
   */
  private async attachThumbnails(
    projectId: string,
    entities: readonly NarrativeEntity[],
    candidates: readonly ReferenceCandidate[],
  ): Promise<ReferenceCandidate[]> {
    if (!candidates.length) return [];
    try {
      const assets=[];
      // Keep PostgREST URL/response sizes bounded for large catalogues. A
      // thousand UUIDs in one .in() exceeds common gateway URL limits.
      for(let offset=0;offset<candidates.length;offset+=80)assets.push(...await this.media.list({projectId,entityIds:candidates.slice(offset,offset+80).map(candidate=>candidate.entityId)}));
      const portraits = resolvePortraitByEntity(entities, assets);
      return candidates.map(candidate => ({
        ...candidate,
        thumbnailUrl: portraits.get(candidate.entityId) ?? null,
      }));
    } catch {
      return [...candidates];
    }
  }
}
