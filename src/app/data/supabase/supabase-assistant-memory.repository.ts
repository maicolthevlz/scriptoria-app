import { Injectable } from '@angular/core';

import { SessionService, supabase } from '../../core/services';
import { requireMutationRow } from '../../core/supabase-mutation';
import type { AssistantMemory, AssistantMemoryKind, AssistantMemoryStatus, UpsertAssistantMemory } from '../../domains/assistant/assistant-memory.models';
import { normalizeAssistantMemory } from '../../domains/assistant/assistant-memory.models';
import { AssistantMemoryRepository } from '../repositories/assistant-memory.repository';

interface AssistantMemoryRow {
  readonly id: string;
  readonly project_id: string;
  readonly owner_user_id: string;
  readonly kind: AssistantMemoryKind;
  readonly memory_key: string;
  readonly summary: string;
  readonly structured_data: Record<string, unknown> | null;
  readonly source_document_id: string | null;
  readonly source_document_ref: string | null;
  readonly source_entity_id: string | null;
  readonly source_entity_ref: string | null;
  readonly confidence: number;
  readonly fingerprint: string;
  readonly status: AssistantMemoryStatus;
  readonly created_at: string;
  readonly updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class SupabaseAssistantMemoryRepository extends AssistantMemoryRepository {
  constructor(private readonly sessions: SessionService) { super(); }

  override async list(projectId: string): Promise<AssistantMemory[]> {
    const userId = this.requireCurrentUserId();
    const { data, error } = await supabase.from('project_ai_memory')
      .select('id,project_id,owner_user_id,kind,memory_key,summary,structured_data,source_document_id,source_document_ref,source_entity_id,source_entity_ref,confidence,fingerprint,status,created_at,updated_at')
      .eq('project_id', projectId).eq('owner_user_id', userId).eq('status', 'ACTIVE').order('updated_at', { ascending: false }).limit(120);
    if (error) throw error;
    this.assertSessionUnchanged(userId);
    return ((data ?? []) as AssistantMemoryRow[]).map(mapMemory);
  }

  override async upsert(input: UpsertAssistantMemory): Promise<AssistantMemory> {
    const userId = this.requireCurrentUserId();
    const memory = normalizeAssistantMemory(input);
    const { data, error } = await supabase.from('project_ai_memory').upsert({
      project_id: memory.projectId,
      owner_user_id: userId,
      kind: memory.kind,
      memory_key: memory.memoryKey,
      summary: memory.summary,
      structured_data: memory.structuredData,
      source_document_id: memory.sourceDocumentId,
      source_entity_id: memory.sourceEntityId,
      confidence: memory.confidence,
      fingerprint: memory.fingerprint,
      status: 'ACTIVE',
      source_document_ref: memory.sourceDocumentId,
      source_entity_ref: memory.sourceEntityId,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'project_id,owner_user_id,kind,memory_key' })
      .select('id,project_id,owner_user_id,kind,memory_key,summary,structured_data,source_document_id,source_document_ref,source_entity_id,source_entity_ref,confidence,fingerprint,status,created_at,updated_at').maybeSingle();
    requireMutationRow({ data, error }, 'La memoria narrativa no se guardó.');
    this.assertSessionUnchanged(userId);
    return mapMemory(data as AssistantMemoryRow);
  }

  override async archive(projectId: string, id: string): Promise<void> {
    const userId = this.requireCurrentUserId();
    const result = await supabase.from('project_ai_memory').update({ status: 'ARCHIVED', updated_at: new Date().toISOString() })
      .eq('project_id', projectId).eq('owner_user_id', userId).eq('id', id).select('id').maybeSingle();
    requireMutationRow(result, 'La memoria narrativa no se archivó.');
    this.assertSessionUnchanged(userId);
  }

  private requireCurrentUserId(): string {
    const userId = this.sessions.user()?.id;
    if (!userId) throw new Error('Se requiere una sesión para acceder a la memoria narrativa.');
    return userId;
  }

  private assertSessionUnchanged(userId: string): void {
    if (this.sessions.user()?.id !== userId) throw new Error('La sesión cambió durante el acceso a la memoria narrativa.');
  }
}

function mapMemory(row: AssistantMemoryRow): AssistantMemory {
  return {
    id: row.id, projectId: row.project_id, kind: row.kind, memoryKey: row.memory_key,
    summary: row.summary, structuredData: row.structured_data ?? {}, sourceDocumentId: row.source_document_ref ?? row.source_document_id,
    sourceEntityId: row.source_entity_ref ?? row.source_entity_id, confidence: Number(row.confidence), fingerprint: row.fingerprint,
    status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
