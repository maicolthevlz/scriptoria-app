import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import { resolveMediaStorageTarget, StorageLocatorRow } from '../../domains/media/media-provider';
import { MediaStoragePort } from '../../domains/media/media-storage.port';
import {
  CreateQuickIdeaInput,
  QuickIdea,
  QuickIdeaPage,
} from '../../domains/ideas/quick-idea.models';
import {
  QuickIdeaListQuery,
  QuickIdeaRepository,
} from '../repositories/quick-idea.repository';
import { requireMutationRow } from '../../core/supabase-mutation';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';

interface IdeaRow {
  id: string;
  project_id: string;
  title: string | null;
  content: string;
  idea_type: QuickIdea['ideaType'];
  status: QuickIdea['status'];
  media_asset_id: string | null;
  converted_entity_id: string | null;
  converted_document_id: string | null;
  converted_event_id: string | null;
  created_at: string;
  updated_at: string;
}

interface IdeaMediaRow extends StorageLocatorRow {
  id: string;
}

const mapIdea = (row: IdeaRow, mediaUrl: string | null = null): QuickIdea => ({
  id: row.id,
  projectId: row.project_id,
  title: row.title,
  content: row.content,
  ideaType: row.idea_type,
  status: row.status,
  mediaAssetId: row.media_asset_id,
  mediaUrl,
  convertedEntityId: row.converted_entity_id,
  convertedDocumentId: row.converted_document_id,
  convertedEventId: row.converted_event_id,
  createdAt: new Date(row.created_at),
  updatedAt: new Date(row.updated_at),
});

@Injectable({ providedIn: 'root' })
export class SupabaseQuickIdeaRepository extends QuickIdeaRepository {
  constructor(
    private readonly invalidation: ProjectReadInvalidationService,
    private readonly mediaStorage: MediaStoragePort,
  ) { super(); }
  override async list(query: QuickIdeaListQuery): Promise<QuickIdeaPage> {
    const page = Math.max(0, query.page ?? 0);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 30));
    const from = page * pageSize;
    let request = supabase.from('quick_ideas').select('*').eq('project_id', query.projectId);
    if (query.status) request = request.eq('status', query.status);
    else request = request.neq('status', 'TRASHED');
    if (query.ideaType) request = request.eq('idea_type', query.ideaType);
    if (query.search?.trim()) {
      const search = this.escapeSearch(query.search);
      request = request.or(`title.ilike.%${search}%,content.ilike.%${search}%`);
    }

    const { data, error } = await request
      .order('updated_at', { ascending: false })
      .range(from, from + pageSize);
    if (error) throw error;

    const rows = (data ?? []) as IdeaRow[];
    const urls = await this.mediaUrls(
      query.projectId,
      rows.map(row => row.media_asset_id).filter((id): id is string => Boolean(id)),
    );
    return {
      items: rows.slice(0, pageSize).map(row =>
        mapIdea(row, row.media_asset_id ? urls.get(row.media_asset_id) ?? null : null)),
      page,
      pageSize,
      hasMore: rows.length > pageSize,
    };
  }

  override async create(input: CreateQuickIdeaInput): Promise<QuickIdea> {
    const { data, error } = await supabase.from('quick_ideas').insert({
      project_id: input.projectId,
      title: input.title?.trim() || null,
      content: input.content.trim(),
      idea_type: input.ideaType,
      status: 'UNCLASSIFIED',
    }).select().single();
    if (error) throw error;
    const idea = mapIdea(data as IdeaRow);
    this.invalidation.projectChanged(input.projectId);
    return idea;
  }

  override async attachMedia(projectId: string, ideaId: string, mediaAssetId: string): Promise<void> {
    const result = await supabase.from('quick_ideas').update({ media_asset_id: mediaAssetId })
      .eq('project_id', projectId).eq('id', ideaId).select('id').maybeSingle();
    requireMutationRow(result, 'La imagen no se vinculó con la idea.');
    this.invalidation.projectChanged(projectId);
  }

  override async setStatus(
    projectId: string,
    ideaId: string,
    status: QuickIdea['status'],
  ): Promise<void> {
    const result = await supabase.from('quick_ideas').update({ status })
      .eq('project_id', projectId).eq('id', ideaId).select('id').maybeSingle();
    requireMutationRow(result, 'El estado de la idea no se actualizó.');
    this.invalidation.projectChanged(projectId);
  }

  override async markConverted(
    projectId: string,
    ideaId: string,
    target: 'entity' | 'document' | 'event',
    targetId: string,
  ): Promise<void> {
    const column = target === 'entity'
      ? 'converted_entity_id'
      : target === 'document'
        ? 'converted_document_id'
        : 'converted_event_id';
    const result = await supabase.from('quick_ideas').update({
      status: 'CONVERTED',
      [column]: targetId,
    }).eq('project_id', projectId).eq('id', ideaId).select('id').maybeSingle();
    requireMutationRow(result, 'La conversión de la idea no se confirmó.');
    this.invalidation.projectChanged(projectId);
  }

  override async createEventFromIdea(idea: QuickIdea): Promise<string> {
    const { data, error } = await supabase.from('timeline_events').insert({
      project_id: idea.projectId,
      title: idea.title?.trim() || idea.content.slice(0, 120),
      description: idea.content,
      importance: 'NORMAL',
      metadata: { sourceIdeaId: idea.id },
    }).select('id').single();
    if (error) throw error;
    await this.markConverted(idea.projectId, idea.id, 'event', data.id as string);
    return data.id as string;
  }

  private async mediaUrls(projectId: string, mediaIds: string[]): Promise<Map<string, string>> {
    if (!mediaIds.length) return new Map();
    const uniqueIds = [...new Set(mediaIds)];
    const assetsResult = await supabase.from('media_assets')
      .select('id,storage_provider,storage_path,object_key')
      .eq('project_id', projectId).in('id', uniqueIds);
    if (assetsResult.error) throw assetsResult.error;
    const assets = (assetsResult.data ?? []) as IdeaMediaRow[];
    if (!assets.length) return new Map();

    return new Map(await this.mediaStorage.resolveReadUrls(
      assets.map(asset => resolveMediaStorageTarget(asset.id, asset)),
      3600,
    ));
  }

  private escapeSearch(value: string): string {
    return value.trim()
      .replaceAll('%', String.raw`\%`)
      .replaceAll('_', String.raw`\_`)
      .replaceAll(',', ' ')
      .replaceAll('(', ' ')
      .replaceAll(')', ' ');
  }
}
