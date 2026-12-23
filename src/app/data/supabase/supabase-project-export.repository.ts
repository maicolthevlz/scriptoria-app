import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import {
  ProjectExportBeat,
  ProjectExportDocument,
  ProjectExportDocumentVersion,
  ProjectExportEntity,
  ProjectExportEntityRelation,
  ProjectExportEntityTypeDefinition,
  ProjectExportEvent,
  ProjectExportFieldDefinition,
  ProjectExportIdea,
  ProjectExportLink,
  ProjectExportMediaAsset,
  ProjectExportThread,
} from '../../domains/export/project-export.models';
import { ProjectExportData, ProjectExportRepository } from '../repositories/project-export.repository';

interface BatchResponse { data: unknown[] | null; error: unknown; }

@Injectable({ providedIn: 'root' })
export class SupabaseProjectExportRepository implements ProjectExportRepository {
  async loadProjectData(projectId: string): Promise<ProjectExportData> {
    const [
      entityTypes, entities, documents, mediaAssets, ideas, events, participations,
      continuityStates, threads, beats, threadEntities, entityRelations, documentRelations,
      writingSessions, revisionMarks,
    ] = await Promise.all([
      this.collect<ProjectExportEntityTypeDefinition>(async (from, to) => { const result = await supabase.from('entity_type_definitions').select('id,type_key,display_name,singular_name,description,icon,color_token,is_system,is_enabled,position,schema_version,config,created_at,updated_at').eq('project_id', projectId).order('position').order('created_at').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportEntity>(async (from, to) => { const result = await supabase.from('entities').select('*').eq('project_id', projectId).neq('status', 'TRASHED').order('sort_order').order('updated_at', { ascending: false }).range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportDocument>(async (from, to) => { const result = await supabase.from('documents').select('*').eq('project_id', projectId).neq('status', 'TRASHED').order('position').order('updated_at', { ascending: false }).range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportMediaAsset>(async (from, to) => { const result = await supabase.from('media_assets').select('id,entity_id,document_id,storage_bucket,storage_path,storage_provider,object_key,variants,checksum,mime_type,size_bytes,width,height,title,description,category,alt_text,artist_name,source_url,copyright_note,story_date,sort_order,metadata,created_at,updated_at').eq('project_id', projectId).order('sort_order').order('created_at').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportIdea>(async (from, to) => { const result = await supabase.from('quick_ideas').select('*').eq('project_id', projectId).neq('status', 'TRASHED').order('created_at').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportEvent>(async (from, to) => { const result = await supabase.from('timeline_events').select('*').eq('project_id', projectId).order('sort_value', { ascending: true, nullsFirst: false }).order('created_at').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportLink>(async (from, to) => { const result = await supabase.from('timeline_event_entities').select('*').eq('project_id', projectId).range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportLink>(async (from, to) => { const result = await supabase.from('continuity_states').select('*').eq('project_id', projectId).order('created_at').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportThread>(async (from, to) => { const result = await supabase.from('story_threads').select('*').eq('project_id', projectId).order('position').order('created_at').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportBeat>(async (from, to) => { const result = await supabase.from('story_thread_beats').select('*').eq('project_id', projectId).order('story_thread_id').order('position').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportLink>(async (from, to) => { const result = await supabase.from('story_thread_entities').select('*').eq('project_id', projectId).range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportEntityRelation>(async (from, to) => { const result = await supabase.from('entity_relations').select('*').eq('project_id', projectId).order('updated_at', { ascending: false }).range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportLink>(async (from, to) => { const result = await supabase.from('document_entity_links').select('*').eq('project_id', projectId).range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportLink>(async (from, to) => { const result = await supabase.from('writing_sessions').select('*').eq('project_id', projectId).order('started_at').range(from, to); return { data: result.data, error: result.error }; }),
      this.collect<ProjectExportLink>(async (from, to) => { const result = await supabase.from('document_revision_marks').select('*').eq('project_id', projectId).order('created_at').range(from, to); return { data: result.data, error: result.error }; }),
    ]);

    const [fields, documentVersions] = await Promise.all([
      this.collectByIds<ProjectExportFieldDefinition>(
        entityTypes.map(definition => definition.id),
        async (ids, from, to) => { const result = await supabase.from('field_definitions').select('id,entity_type_id,section_key,field_key,label,description,field_type,placeholder,is_required,is_system,is_visible,position,options,validation,created_at,updated_at').in('entity_type_id', ids).order('entity_type_id').order('position').order('created_at').range(from, to); return { data: result.data, error: result.error }; },
      ),
      this.collectByIds<ProjectExportDocumentVersion>(
        documents.map(document => document.id),
        async (ids, from, to) => { const result = await supabase.from('document_versions').select('id,document_id,version,title,summary,content_json,plain_text,status,writing_status,metadata,word_count,created_at').eq('project_id', projectId).in('document_id', ids).order('document_id').order('version').range(from, to); return { data: result.data, error: result.error }; },
      ),
    ]);

    return { entityTypes, fields, entities, documents, documentVersions, mediaAssets, ideas, events, participations, continuityStates, threads, beats, threadEntities, entityRelations, documentRelations, writingSessions, revisionMarks };
  }

  private async collect<T>(load: (from: number, to: number) => Promise<BatchResponse>): Promise<T[]> {
    const batchSize = 1000;
    const items: T[] = [];
    for (let from = 0; ; from += batchSize) {
      const result = await load(from, from + batchSize - 1);
      if (result.error) throw result.error;
      const rows = (result.data ?? []) as T[];
      items.push(...rows);
      if (rows.length < batchSize) return items;
    }
  }

  private async collectByIds<T>(ids: readonly string[], load: (ids: readonly string[], from: number, to: number) => Promise<BatchResponse>): Promise<T[]> {
    const uniqueIds = [...new Set(ids)];
    const items: T[] = [];
    for (let offset = 0; offset < uniqueIds.length; offset += 100) {
      items.push(...await this.collect<T>((from, to) => load(uniqueIds.slice(offset, offset + 100), from, to)));
    }
    return items;
  }
}
