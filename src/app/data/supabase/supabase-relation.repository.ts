import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import { EntityRelation, RelationHistoryEntry } from '../../domains/relations/relation.models';
import { CreateRelationInput, UpdateRelationInput } from '../../domains/relations/relation.models';
import { RelationRepository } from '../repositories/relation.repository';
import { requireMutationRow } from '../../core/supabase-mutation';

interface RelationRow {
  id: string;
  project_id: string;
  source_entity_id: string;
  target_entity_id: string;
  relation_type: string;
  source_label: string;
  target_label: string | null;
  description: string | null;
  status: string | null;
  strength: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export function relationHistory(metadata: Record<string, unknown> | null | undefined): RelationHistoryEntry[] {
  const value = metadata?.['history'];
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is RelationHistoryEntry => {
    if (!entry || typeof entry !== 'object') return false;
    const item = entry as Record<string, unknown>;
    return typeof item['id'] === 'string' && typeof item['note'] === 'string' && typeof item['createdAt'] === 'string';
  });
}

function mapRelation(row: RelationRow, names: Map<string, string>): EntityRelation {
  const metadata = row.metadata ?? {};
  return {
    id: row.id,
    projectId: row.project_id,
    sourceEntityId: row.source_entity_id,
    targetEntityId: row.target_entity_id,
    sourceName: names.get(row.source_entity_id) ?? 'Entidad eliminada',
    targetName: names.get(row.target_entity_id) ?? 'Entidad eliminada',
    relationType: row.relation_type,
    sourceLabel: row.source_label,
    targetLabel: row.target_label,
    description: row.description,
    status: row.status,
    strength: row.strength,
    history: relationHistory(metadata),
    metadata,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

@Injectable({ providedIn: 'root' })
export class SupabaseRelationRepository extends RelationRepository {
  override async listForEntity(projectId: string, entityId: string): Promise<EntityRelation[]> {
    const { data, error } = await supabase
      .from('entity_relations')
      .select('*')
      .eq('project_id', projectId)
      .or(`source_entity_id.eq.${entityId},target_entity_id.eq.${entityId}`)
      .order('updated_at', { ascending: false });
    if (error) throw error;
    const rows = (data ?? []) as RelationRow[];
    return this.attachNames(projectId, rows);
  }

  override async create(input: CreateRelationInput): Promise<EntityRelation> {
    const { data, error } = await supabase.from('entity_relations').insert({
      project_id: input.projectId,
      source_entity_id: input.sourceEntityId,
      target_entity_id: input.targetEntityId,
      relation_type: input.relationType.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
      source_label: input.sourceLabel.trim(),
      target_label: input.targetLabel?.trim() || null,
      description: input.description?.trim() || null,
      status: input.status?.trim() || null,
      strength: input.strength ?? null,
      metadata: { history: [] },
    }).select().single();
    if (error) throw error;
    return (await this.attachNames(input.projectId, [data as RelationRow]))[0];
  }

  override async update(projectId: string, relationId: string, changes: UpdateRelationInput): Promise<EntityRelation> {
    const row = {
      source_label: changes.sourceLabel?.trim(),
      target_label: changes.targetLabel?.trim(),
      description: changes.description?.trim(),
      status: changes.status?.trim(),
      strength: changes.strength,
      metadata: changes.metadata,
    };
    const clean = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
    const { data, error } = await supabase.from('entity_relations').update(clean).eq('project_id', projectId).eq('id', relationId).select().single();
    if (error) throw error;
    return (await this.attachNames(projectId, [data as RelationRow]))[0];
  }

  override async addHistory(projectId: string, relation: EntityRelation, entry: RelationHistoryEntry): Promise<EntityRelation> {
    const metadata = { ...relation.metadata, history: [...relation.history, entry] };
    return this.update(projectId, relation.id, { metadata });
  }

  override async remove(projectId: string, relationId: string): Promise<void> {
    const result = await supabase.from('entity_relations').delete()
      .eq('project_id', projectId).eq('id', relationId).select('id').maybeSingle();
    requireMutationRow(result, 'La relación no se eliminó.');
  }

  private async attachNames(projectId: string, rows: RelationRow[]): Promise<EntityRelation[]> {
    if (!rows.length) return [];
    const ids = [...new Set(rows.flatMap(row => [row.source_entity_id, row.target_entity_id]))];
    const { data, error } = await supabase.from('entities').select('id,name').eq('project_id', projectId).in('id', ids);
    if (error) throw error;
    const names = new Map((data ?? []).map(item => [item.id as string, item.name as string]));
    return rows.map(row => mapRelation(row, names));
  }
}
