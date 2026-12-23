import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import { AppearanceOption, CharacterAppearance } from '../../domains/appearances/appearance.models';
import { AppearanceRepository } from '../repositories/appearance.repository';
import { requireMutationRow } from '../../core/supabase-mutation';

interface DocumentLinkRow { id: string; project_id: string; document_id: string; entity_id: string; link_role: string; }
interface EventLinkRow { project_id: string; event_id: string; entity_id: string; role: string; }
interface DocumentRow { id: string; document_type: string; title: string; summary: string | null; status: string; }
interface EventRow { id: string; title: string; description: string | null; display_date: string | null; }

@Injectable({ providedIn: 'root' })
export class SupabaseAppearanceRepository extends AppearanceRepository {
  override async listForEntity(projectId: string, entityId: string): Promise<CharacterAppearance[]> {
    const [documentLinksResult, eventLinksResult] = await Promise.all([
      supabase.from('document_entity_links').select('id,project_id,document_id,entity_id,link_role').eq('project_id', projectId).eq('entity_id', entityId),
      supabase.from('timeline_event_entities').select('project_id,event_id,entity_id,role').eq('project_id', projectId).eq('entity_id', entityId),
    ]);
    if (documentLinksResult.error) throw documentLinksResult.error;
    if (eventLinksResult.error) throw eventLinksResult.error;
    const documentLinks = (documentLinksResult.data ?? []) as DocumentLinkRow[];
    const eventLinks = (eventLinksResult.data ?? []) as EventLinkRow[];
    const [documents, events] = await Promise.all([
      this.documentsById(projectId, documentLinks.map(item => item.document_id)),
      this.eventsById(projectId, eventLinks.map(item => item.event_id)),
    ]);
    return [
      ...documentLinks.flatMap(link => {
        const document = documents.get(link.document_id);
        return document ? [{
          key: `document:${link.id}`,
          linkId: link.id,
          projectId,
          entityId,
          kind: 'DOCUMENT' as const,
          targetId: document.id,
          targetType: document.document_type,
          title: document.title,
          role: link.link_role,
          detail: document.summary,
          route: `/projects/${projectId}/documents/${document.id}`,
        }] : [];
      }),
      ...eventLinks.flatMap(link => {
        const event = events.get(link.event_id);
        return event ? [{
          key: `event:${link.event_id}:${link.role}`,
          linkId: null,
          projectId,
          entityId,
          kind: 'EVENT' as const,
          targetId: event.id,
          targetType: 'EVENT',
          title: event.title,
          role: link.role,
          detail: event.display_date || event.description,
          route: `/projects/${projectId}/timeline`,
        }] : [];
      }),
    ];
  }

  override async listDocumentOptions(projectId: string): Promise<AppearanceOption[]> {
    const { data, error } = await supabase.from('documents').select('id,document_type,title,summary,status').eq('project_id', projectId).in('document_type', ['CHAPTER', 'SCENE']).neq('status', 'TRASHED').order('position').limit(200);
    if (error) throw error;
    return ((data ?? []) as DocumentRow[]).map(item => ({ id: item.id, type: item.document_type, title: item.title, detail: item.summary }));
  }

  override async listEventOptions(projectId: string): Promise<AppearanceOption[]> {
    const { data, error } = await supabase.from('timeline_events').select('id,title,description,display_date').eq('project_id', projectId).order('sort_value', { nullsFirst: false }).limit(200);
    if (error) throw error;
    return ((data ?? []) as EventRow[]).map(item => ({ id: item.id, type: 'EVENT', title: item.title, detail: item.display_date || item.description }));
  }

  override async linkDocument(projectId: string, documentId: string, entityId: string, role: string): Promise<void> {
    const { error } = await supabase.from('document_entity_links').insert({ project_id: projectId, document_id: documentId, entity_id: entityId, link_role: role });
    if (error) throw error;
  }

  override async unlinkDocument(projectId: string, linkId: string): Promise<void> {
    const result = await supabase.from('document_entity_links').delete()
      .eq('project_id', projectId).eq('id', linkId).select('id').maybeSingle();
    requireMutationRow(result, 'La aparición en el documento no se eliminó.');
  }

  override async linkEvent(projectId: string, eventId: string, entityId: string, role: string): Promise<void> {
    const { error } = await supabase.from('timeline_event_entities').insert({ project_id: projectId, event_id: eventId, entity_id: entityId, role: role.trim().toUpperCase() });
    if (error) throw error;
  }

  override async unlinkEvent(projectId: string, eventId: string, entityId: string, role: string): Promise<void> {
    const result = await supabase.from('timeline_event_entities').delete()
      .eq('project_id', projectId).eq('event_id', eventId).eq('entity_id', entityId).eq('role', role)
      .select('event_id').maybeSingle();
    requireMutationRow(result, 'La aparición en el evento no se eliminó.');
  }

  private async documentsById(projectId: string, ids: string[]): Promise<Map<string, DocumentRow>> {
    if (!ids.length) return new Map();
    const { data, error } = await supabase.from('documents').select('id,document_type,title,summary,status').eq('project_id', projectId).in('id', ids);
    if (error) throw error;
    return new Map(((data ?? []) as DocumentRow[]).map(item => [item.id, item]));
  }

  private async eventsById(projectId: string, ids: string[]): Promise<Map<string, EventRow>> {
    if (!ids.length) return new Map();
    const { data, error } = await supabase.from('timeline_events').select('id,title,description,display_date').eq('project_id', projectId).in('id', ids);
    if (error) throw error;
    return new Map(((data ?? []) as EventRow[]).map(item => [item.id, item]));
  }
}
