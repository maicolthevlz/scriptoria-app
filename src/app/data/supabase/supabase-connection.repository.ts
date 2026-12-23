import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import { ConnectionOption, ConnectionWorkspace, ProjectConnection } from '../../domains/connections/connection.models';
import { ConnectionRepository } from '../repositories/connection.repository';
import {
  moduleByEntityType,
  resolveEntityNavigation,
  worldbuildingEntityTypeIds,
} from '../repositories/entity-navigation';
import { requireMutationRow } from '../../core/supabase-mutation';

interface EntityRow { id: string; entity_type_id: string; name: string; type_key: string; }
interface DocumentRow { id: string; title: string; document_type: string; updated_at: string; }
interface EventRow { id: string; title: string; updated_at: string; }
interface RelationRow { id: string; project_id: string; source_entity_id: string; target_entity_id: string; relation_type: string; source_label: string; target_label: string | null; description: string | null; updated_at: string; }
interface DocumentLinkRow { id: string; entity_id: string; document_id: string; link_role: string; created_at: string; }
interface EventLinkRow { event_id: string; entity_id: string; role: string; }
interface ModuleNavigationRow { id:string;entity_type_id:string|null; }
interface EntityTypeNavigationRow { id:string;config:Record<string,unknown>|null; }

@Injectable({ providedIn: 'root' })
export class SupabaseConnectionRepository extends ConnectionRepository {
  override async workspace(projectId: string): Promise<ConnectionWorkspace> {
    const [entityResult, documentResult, eventResult, relationResult, documentLinkResult, eventLinkResult, moduleResult, entityTypeResult] = await Promise.all([
      supabase.from('entities').select('id,entity_type_id,name,type_key').eq('project_id', projectId).neq('status', 'TRASHED').order('name').limit(500),
      supabase.from('documents').select('id,title,document_type,updated_at').eq('project_id', projectId).neq('status', 'TRASHED').order('position').limit(500),
      supabase.from('timeline_events').select('id,title,updated_at').eq('project_id', projectId).order('sort_value', { nullsFirst: false }).limit(500),
      supabase.from('entity_relations').select('id,project_id,source_entity_id,target_entity_id,relation_type,source_label,target_label,description,updated_at').eq('project_id', projectId).order('updated_at', { ascending: false }).limit(500),
      supabase.from('document_entity_links').select('id,entity_id,document_id,link_role,created_at').eq('project_id', projectId).order('created_at', { ascending: false }).limit(500),
      supabase.from('timeline_event_entities').select('event_id,entity_id,role').eq('project_id', projectId).limit(500),
      supabase.from('project_modules').select('id,entity_type_id').eq('project_id', projectId).not('entity_type_id', 'is', null).order('position'),
      supabase.from('entity_type_definitions').select('id,config').eq('project_id', projectId),
    ]);
    const failure = [entityResult, documentResult, eventResult, relationResult, documentLinkResult, eventLinkResult, moduleResult, entityTypeResult].find(result => result.error);
    if (failure?.error) throw failure.error;

    const entityRows = (entityResult.data ?? []) as EntityRow[];
    const documentRows = (documentResult.data ?? []) as DocumentRow[];
    const eventRows = (eventResult.data ?? []) as EventRow[];
    const entities = new Map(entityRows.map(row => [row.id, row]));
    const documents = new Map(documentRows.map(row => [row.id, row]));
    const events = new Map(eventRows.map(row => [row.id, row]));
    const navigationContext = {
      moduleByEntityType: moduleByEntityType((moduleResult.data ?? []) as ModuleNavigationRow[]),
      worldbuildingEntityTypeIds: worldbuildingEntityTypeIds((entityTypeResult.data ?? []) as EntityTypeNavigationRow[]),
    };
    const connections: ProjectConnection[] = [];

    for (const row of (relationResult.data ?? []) as RelationRow[]) {
      const source = entities.get(row.source_entity_id); const target = entities.get(row.target_entity_id);
      if (!source || !target) continue;
      connections.push({ id: row.id, projectId, kind: 'ENTITY', sourceId: source.id, sourceName: source.name, sourceType: source.type_key, sourceNavigation: resolveEntityNavigation(source.type_key, source.entity_type_id, navigationContext), targetId: target.id, targetName: target.name, targetType: target.type_key, targetNavigation: resolveEntityNavigation(target.type_key, target.entity_type_id, navigationContext), forwardLabel: row.source_label || row.relation_type, reverseLabel: row.target_label, description: row.description, updatedAt: new Date(row.updated_at) });
    }
    for (const row of (documentLinkResult.data ?? []) as DocumentLinkRow[]) {
      const source = entities.get(row.entity_id); const target = documents.get(row.document_id);
      if (!source || !target) continue;
      connections.push({ id: row.id, projectId, kind: 'DOCUMENT', sourceId: source.id, sourceName: source.name, sourceType: source.type_key, sourceNavigation: resolveEntityNavigation(source.type_key, source.entity_type_id, navigationContext), targetId: target.id, targetName: target.title, targetType: target.document_type, targetNavigation: null, forwardLabel: row.link_role, reverseLabel: null, description: null, updatedAt: new Date(row.created_at) });
    }
    for (const row of (eventLinkResult.data ?? []) as EventLinkRow[]) {
      const source = entities.get(row.entity_id); const target = events.get(row.event_id);
      if (!source || !target) continue;
      connections.push({ id: `${row.event_id}:${row.entity_id}:${row.role}`, projectId, kind: 'EVENT', sourceId: source.id, sourceName: source.name, sourceType: source.type_key, sourceNavigation: resolveEntityNavigation(source.type_key, source.entity_type_id, navigationContext), targetId: target.id, targetName: target.title, targetType: 'EVENT', targetNavigation: null, forwardLabel: row.role, reverseLabel: null, description: null, updatedAt: new Date(0) });
    }
    connections.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.sourceName.localeCompare(b.sourceName, 'es'));
    return {
      connections,
      entities: entityRows.map(row => ({ id: row.id, name: row.name, type: row.type_key })),
      documents: documentRows.map(row => ({ id: row.id, name: row.title, type: row.document_type })),
      events: eventRows.map(row => ({ id: row.id, name: row.title, type: 'EVENT' })),
    };
  }

  override async connectEntities(input: { projectId: string; sourceId: string; targetId: string; relationType: string; forwardLabel: string; reverseLabel?: string; description?: string; strength?: number }): Promise<ProjectConnection> {
    const { data, error } = await supabase.from('entity_relations').insert({
      project_id: input.projectId, source_entity_id: input.sourceId, target_entity_id: input.targetId,
      relation_type: input.relationType.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_'), source_label: input.forwardLabel.trim(),
      target_label: input.reverseLabel?.trim() || null, description: input.description?.trim() || null, strength: input.strength ?? null, metadata: { history: [] },
    }).select('id,project_id,source_entity_id,target_entity_id,relation_type,source_label,target_label,description,updated_at').single();
    if (error) throw error;
    return this.hydrateCreated(input.projectId, 'ENTITY', data as RelationRow);
  }

  override async connectDocument(input: { projectId: string; entityId: string; documentId: string; role: string }): Promise<ProjectConnection> {
    const { data, error } = await supabase.from('document_entity_links').insert({ project_id: input.projectId, entity_id: input.entityId, document_id: input.documentId, link_role: input.role }).select('id,entity_id,document_id,link_role,created_at').single();
    if (error) throw error;
    return this.hydrateCreated(input.projectId, 'DOCUMENT', data as DocumentLinkRow);
  }

  override async connectEvent(input: { projectId: string; entityId: string; eventId: string; role: string }): Promise<ProjectConnection> {
    const { data, error } = await supabase.from('timeline_event_entities').insert({
      project_id: input.projectId,
      entity_id: input.entityId,
      event_id: input.eventId,
      role: input.role.trim().toUpperCase(),
      metadata: {},
    }).select('event_id,entity_id,role').single();
    if (error) throw error;
    return this.hydrateCreated(input.projectId, 'EVENT', data as EventLinkRow);
  }

  override async remove(projectId: string, connection: Pick<ProjectConnection, 'id' | 'kind'>): Promise<void> {
    if (connection.kind === 'ENTITY') {
      const result = await supabase.from('entity_relations').delete()
        .eq('project_id', projectId).eq('id', connection.id).select('id').maybeSingle();
      requireMutationRow(result, 'La conexión entre entidades no se eliminó.');
      return;
    }
    if (connection.kind === 'DOCUMENT') {
      const result = await supabase.from('document_entity_links').delete()
        .eq('project_id', projectId).eq('id', connection.id).select('id').maybeSingle();
      requireMutationRow(result, 'La conexión con el documento no se eliminó.');
      return;
    }
    const [eventId, entityId, ...roleParts] = connection.id.split(':');
    const role = roleParts.join(':');
    if (!eventId || !entityId || !role) throw new Error('La conexión de evento no es válida.');
    const result = await supabase.from('timeline_event_entities').delete()
      .eq('project_id', projectId).eq('event_id', eventId).eq('entity_id', entityId).eq('role', role)
      .select('event_id').maybeSingle();
    requireMutationRow(result, 'La conexión con el evento no se eliminó.');
  }

  private async hydrateCreated(projectId: string, kind: ProjectConnection['kind'], row: RelationRow | DocumentLinkRow | EventLinkRow): Promise<ProjectConnection> {
    const workspace = await this.workspace(projectId);
    const id = kind === 'EVENT' ? `${(row as EventLinkRow).event_id}:${(row as EventLinkRow).entity_id}:${(row as EventLinkRow).role}` : (row as RelationRow | DocumentLinkRow).id;
    const item = workspace.connections.find(connection => connection.kind === kind && connection.id === id);
    if (!item) throw new Error('La conexión se guardó, pero no se pudo volver a cargar.');
    return item;
  }
}
