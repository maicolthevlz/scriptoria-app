import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import type { ProjectTag } from '../../domains/writing-surface/writing-surface.models';
import {
  ProjectTagRepository,
  SyncDocumentReferencesInput,
  SyncDocumentTagsInput,
} from '../repositories/project-tag.repository';

/*
 * These two mirror `writing-surface.models` and the SQL check constraints, and
 * are restated here on purpose.
 *
 * This repository is bound eagerly in `entity.providers`, so importing the
 * models module for them would pull the whole writing surface — slash command
 * catalogue, ranking, label tables — into the initial bundle for every user,
 * including those who never open a chapter. `writing-surface.models.spec.ts`
 * asserts the shared definitions, and the database rejects anything that slips
 * through either way.
 */
const TAG_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,48}$/u;
const MAX_TAGS_PER_DOCUMENT = 50;

interface TagRow {
  id: string;
  project_id: string;
  slug: string;
  label: string;
  color: string | null;
}

interface DocumentTagRow {
  tag_id: string;
  project_tags: TagRow | TagRow[] | null;
}

const mapTag = (row: TagRow): ProjectTag => ({
  id: row.id,
  projectId: row.project_id,
  slug: row.slug,
  label: row.label,
  color: row.color,
});

@Injectable({ providedIn: 'root' })
export class SupabaseProjectTagRepository extends ProjectTagRepository {
  override async list(projectId: string): Promise<readonly ProjectTag[]> {
    const { data, error } = await supabase
      .from('project_tags')
      .select('id,project_id,slug,label,color')
      .eq('project_id', projectId)
      .order('slug')
      .limit(200);
    if (error) throw error;
    return ((data ?? []) as TagRow[]).map(mapTag);
  }

  override async listForDocument(projectId: string, documentId: string): Promise<readonly ProjectTag[]> {
    const { data, error } = await supabase
      .from('document_tags')
      .select('tag_id,project_tags!inner(id,project_id,slug,label,color)')
      .eq('project_id', projectId)
      .eq('document_id', documentId)
      .limit(MAX_TAGS_PER_DOCUMENT);
    if (error) throw error;

    const tags: ProjectTag[] = [];
    for (const row of (data ?? []) as DocumentTagRow[]) {
      const joined = Array.isArray(row.project_tags) ? row.project_tags[0] : row.project_tags;
      if (joined) tags.push(mapTag(joined));
    }
    return tags;
  }

  /**
   * Invalid slugs are dropped rather than rejected. A `#` followed by an emoji
   * is not an error the writer should be shown mid-sentence — it simply is not
   * a tag, and the rest of the chapter must still save.
   */
  override async syncDocumentTags(input: SyncDocumentTagsInput): Promise<number> {
    const valid = input.tags
      .filter(tag => TAG_SLUG_PATTERN.test(tag.slug))
      .slice(0, MAX_TAGS_PER_DOCUMENT);

    const { data, error } = await supabase.rpc('sync_document_tags', {
      target_project_id: input.projectId,
      target_document_id: input.documentId,
      requested_slugs: valid.map(tag => tag.slug),
      requested_labels: valid.map(tag => tag.label.slice(0, 50)),
    });
    if (error) throw error;
    return Number(data ?? 0);
  }

  override async syncDocumentReferences(input: SyncDocumentReferencesInput): Promise<number> {
    const { data, error } = await supabase.rpc('sync_document_entity_references', {
      target_project_id: input.projectId,
      target_document_id: input.documentId,
      referenced_entity_ids: [...new Set(input.entityIds)],
    });
    if (error) throw error;
    return Number(data ?? 0);
  }

  override async documentsWithTag(projectId: string, slug: string): Promise<readonly string[]> {
    const { data, error } = await supabase
      .from('document_tags')
      .select('document_id,project_tags!inner(slug)')
      .eq('project_id', projectId)
      .eq('project_tags.slug', slug)
      .limit(200);
    if (error) throw error;
    return ((data ?? []) as { document_id: string }[]).map(row => row.document_id);
  }
}
