import { Injectable } from '@angular/core';
import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { supabase } from '../../core/services';
import { resolveMediaStorageTarget, StorageLocatorRow } from '../../domains/media/media-provider';
import { MediaStoragePort } from '../../domains/media/media-storage.port';
import { GlobalSearchResult, GlobalSearchResultType, buildSearchSnippet, searchImagePlaceholder } from '../../domains/search/search.models';
import {
  EntityNavigation,
  moduleByEntityType,
  resolveEntityNavigation,
  worldbuildingEntityTypeIds,
} from '../repositories/entity-navigation';
import { GlobalSearchQuery, SearchRepository, normalizeSearchPagination, searchFilterValue } from '../repositories/search.repository';

interface EntitySearchRow { id:string;entity_type_id:string;type_key:string;name:string;subtitle:string|null;summary:string|null;cover_media_id:string|null;updated_at:string; }
interface DocumentSearchRow { id:string;document_type:string;title:string;summary:string|null;plain_text:string|null;updated_at:string; }
interface IdeaSearchRow { id:string;idea_type:string;title:string|null;content:string;status:string;media_asset_id:string|null;updated_at:string; }
interface EventSearchRow { id:string;title:string;description:string|null;display_date:string|null;updated_at:string; }
interface ThreadSearchRow { id:string;thread_type:string;title:string;description:string|null;updated_at:string; }
interface ModuleNavigationRow { id:string;entity_type_id:string|null; }
interface EntityTypeNavigationRow { id:string;config:Record<string,unknown>|null; }
interface SearchMediaRow extends StorageLocatorRow { id: string; }

@Injectable({ providedIn: 'root' })
export class SupabaseSearchRepository extends SearchRepository {
  constructor(
    private readonly cache: ClientReadCacheService,
    private readonly mediaStorage: MediaStoragePort,
  ) {
    super();
  }

  override search(query: GlobalSearchQuery) {
    const pagination = normalizeSearchPagination(query.page, query.pageSize);
    const term = searchFilterValue(query.term);
    if (!term) return Promise.resolve({ items: [], page: pagination.page, pageSize: pagination.pageSize, hasMore: false });
    return this.cache.getOrLoad(
      `search:${query.projectId}:${term}:${pagination.page}:${pagination.pageSize}`,
      () => this.searchNetwork(query),
      { scope: 'search', ttlMs: 12_000 },
    );
  }

  private async searchNetwork(query: GlobalSearchQuery) {
    const pagination = normalizeSearchPagination(query.page, query.pageSize);
    const term = searchFilterValue(query.term);
    if (!term) return { items: [], page: pagination.page, pageSize: pagination.pageSize, hasMore: false };
    const pattern = `%${term}%`;
    const [entities, documents, ideas, events, threads, modules, entityTypes] = await Promise.all([
      abortable(supabase.from('entities').select('id,entity_type_id,type_key,name,subtitle,summary,cover_media_id,updated_at').eq('project_id', query.projectId).neq('status', 'TRASHED').or(`name.ilike.${pattern},subtitle.ilike.${pattern},summary.ilike.${pattern}`).order('updated_at', { ascending: false }).range(0, pagination.scanEnd), query.signal),
      abortable(supabase.from('documents').select('id,document_type,title,summary,plain_text,updated_at').eq('project_id', query.projectId).neq('status', 'TRASHED').or(`title.ilike.${pattern},summary.ilike.${pattern},plain_text.ilike.${pattern}`).order('updated_at', { ascending: false }).range(0, pagination.scanEnd), query.signal),
      abortable(supabase.from('quick_ideas').select('id,idea_type,title,content,status,media_asset_id,updated_at').eq('project_id', query.projectId).neq('status', 'TRASHED').or(`title.ilike.${pattern},content.ilike.${pattern}`).order('updated_at', { ascending: false }).range(0, pagination.scanEnd), query.signal),
      abortable(supabase.from('timeline_events').select('id,title,description,display_date,updated_at').eq('project_id', query.projectId).or(`title.ilike.${pattern},description.ilike.${pattern},display_date.ilike.${pattern}`).order('updated_at', { ascending: false }).range(0, pagination.scanEnd), query.signal),
      abortable(supabase.from('story_threads').select('id,thread_type,title,description,updated_at').eq('project_id', query.projectId).or(`title.ilike.${pattern},description.ilike.${pattern}`).order('updated_at', { ascending: false }).range(0, pagination.scanEnd), query.signal),
      abortable(supabase.from('project_modules').select('id,entity_type_id').eq('project_id', query.projectId).not('entity_type_id', 'is', null).order('position'), query.signal),
      abortable(supabase.from('entity_type_definitions').select('id,config').eq('project_id', query.projectId), query.signal),
    ]);
    const failure = [entities, documents, ideas, events, threads, modules, entityTypes].find(result => result.error);
    if (failure?.error) throw failure.error;

    const entityRows = (entities.data ?? []) as EntitySearchRow[];
    const ideaRows = (ideas.data ?? []) as IdeaSearchRow[];
    const navigationContext = {
      moduleByEntityType: moduleByEntityType((modules.data ?? []) as ModuleNavigationRow[]),
      worldbuildingEntityTypeIds: worldbuildingEntityTypeIds((entityTypes.data ?? []) as EntityTypeNavigationRow[]),
    };
    const results: GlobalSearchResult[] = [
      ...entityRows.map(row => this.result(
        'ENTITY',
        row.type_key,
        row.id,
        row.name,
        [row.subtitle, row.summary],
        row.updated_at,
        query.term,
        resolveEntityNavigation(row.type_key, row.entity_type_id, navigationContext),
      )),
      ...((documents.data ?? []) as DocumentSearchRow[]).map(row => this.result('DOCUMENT', row.document_type, row.id, row.title, [row.summary, row.plain_text], row.updated_at, query.term)),
      ...ideaRows.map(row => this.result(
        'QUICK_IDEA',
        row.idea_type,
        row.id,
        row.title?.trim() || row.content.slice(0, 80),
        [row.content],
        row.updated_at,
        query.term,
        null,
        { status: row.status, q: query.term.trim() },
      )),
      ...((events.data ?? []) as EventSearchRow[]).map(row => this.result('TIMELINE_EVENT', 'EVENT', row.id, row.title, [row.display_date, row.description], row.updated_at, query.term)),
      ...((threads.data ?? []) as ThreadSearchRow[]).map(row => this.result('STORY_THREAD', row.thread_type, row.id, row.title, [row.description], row.updated_at, query.term)),
    ].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.id.localeCompare(b.id));
    const items = results.slice(pagination.from, pagination.from + pagination.pageSize);
    // Sign only the page that will render. Previous code signed media for all
    // look-ahead candidates even though most of them were discarded.
    await this.attachPrivateImages(query.projectId, items, entityRows, ideaRows, query.signal);
    return {
      items,
      page: pagination.page,
      pageSize: pagination.pageSize,
      hasMore: results.length > pagination.from + pagination.pageSize,
    };
  }

  private result(
    resultType: GlobalSearchResultType,
    sourceType: string,
    targetId: string,
    title: string,
    values: readonly (string | null)[],
    updatedAt: string,
    term: string,
    entityNavigation: EntityNavigation | null = null,
    navigationQueryParams: Readonly<Record<string, string>> | null = null,
  ): GlobalSearchResult {
    return {
      id: `${resultType}:${targetId}`, targetId, resultType, sourceType, title,
      snippet: buildSearchSnippet(values, term), updatedAt: new Date(updatedAt), imageUrl: null,
      imagePlaceholder: searchImagePlaceholder(resultType, sourceType), entityNavigation, navigationQueryParams,
    };
  }

  private async attachPrivateImages(projectId: string, results: GlobalSearchResult[], entities: EntitySearchRow[], ideas: IdeaSearchRow[], signal?: AbortSignal): Promise<void> {
    const targetMedia = new Map<string, string>();
    for (const row of entities) if (row.cover_media_id) targetMedia.set(`ENTITY:${row.id}`, row.cover_media_id);
    for (const row of ideas) if (row.media_asset_id) targetMedia.set(`QUICK_IDEA:${row.id}`, row.media_asset_id);
    const ids = [...new Set(targetMedia.values())]; if (!ids.length) return;
    const { data, error } = await abortable(supabase.from('media_assets')
      .select('id,storage_provider,storage_path,object_key')
      .eq('project_id', projectId).in('id', ids), signal);
    if (error) throw error;
    const rows = (data ?? []) as SearchMediaRow[];
    const urls = await this.mediaStorage.resolveReadUrls(
      rows.map(row => resolveMediaStorageTarget(row.id, row)),
      3600,
    );
    for (const result of results) {
      const mediaId = targetMedia.get(`${result.resultType}:${result.targetId}`);
      if (mediaId) result.imageUrl = urls.get(mediaId) ?? null;
    }
  }
}

function abortable<T>(request: T, signal?: AbortSignal): T {
  if (!signal) return request;
  return (request as T & { abortSignal: (value: AbortSignal) => T }).abortSignal(signal);
}
