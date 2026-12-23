import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import {
  ContinuityIssue,
  ContinuityState,
  TimelineEvent,
  TimelineParticipation,
  detectContinuityIssues,
} from '../../domains/timeline/timeline.models';
import {
  CreateContinuityStateInput,
  CreateTimelineEventInput,
  TimelineListResult,
  TimelineRepository,
} from '../repositories/timeline.repository';
import { requireMutationRow } from '../../core/supabase-mutation';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';

interface EventRow {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  display_date: string | null;
  sort_value: number | null;
  duration_value: number | null;
  duration_unit: string | null;
  importance: TimelineEvent['importance'];
  location_entity_id: string | null;
  document_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

interface StateRow {
  id: string;
  project_id: string;
  subject_entity_id: string;
  property_key: ContinuityState['propertyKey'];
  value_entity_id: string | null;
  value_data: Record<string, unknown> | null;
  starts_at_event_id: string | null;
  ends_at_event_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

const mapEvent = (row: EventRow): TimelineEvent => ({
  id: row.id,
  projectId: row.project_id,
  title: row.title,
  description: row.description,
  displayDate: row.display_date,
  sortValue: row.sort_value === null ? null : Number(row.sort_value),
  durationValue: row.duration_value === null ? null : Number(row.duration_value),
  durationUnit: row.duration_unit,
  importance: row.importance,
  locationEntityId: row.location_entity_id,
  documentId: row.document_id,
  metadata: row.metadata ?? {},
  createdAt: new Date(row.created_at),
  updatedAt: new Date(row.updated_at),
});

@Injectable({ providedIn: 'root' })
export class SupabaseTimelineRepository extends TimelineRepository {
  constructor(private readonly invalidation: ProjectReadInvalidationService) { super(); }
  override async listEvents(projectId: string, search = '', page = 0): Promise<TimelineListResult> {
    const pageSize = 30;
    const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
    const from = safePage * pageSize;
    let request = supabase.from('timeline_events').select('*').eq('project_id', projectId);
    if (search.trim()) {
      request = request.ilike('title', `%${search.trim().replaceAll('%', '\\%').replaceAll('_', '\\_')}%`);
    }
    const { data, error } = await request
      .order('sort_value', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true })
      .range(from, from + pageSize);
    if (error) throw error;
    const rows = (data ?? []) as EventRow[];
    return {
      items: rows.slice(0, pageSize).map(mapEvent),
      page: safePage,
      pageSize,
      hasMore: rows.length > pageSize,
    };
  }

  override async getEvent(projectId: string, eventId: string): Promise<TimelineEvent> {
    const { data, error } = await supabase
      .from('timeline_events')
      .select('*')
      .eq('project_id', projectId)
      .eq('id', eventId)
      .single();
    if (error) throw error;
    return mapEvent(data as EventRow);
  }

  override async createEvent(projectId: string, input: CreateTimelineEventInput): Promise<TimelineEvent> {
    const metadata={...input.metadata};
    if(input.narrativeMode!==undefined)metadata['narrativeMode']=input.narrativeMode;
    else if(!('narrativeMode' in metadata)&&!('sceneType' in metadata))metadata['narrativeMode']='CANONICAL';
    const { data, error } = await supabase.from('timeline_events').insert({
      project_id: projectId,
      title: input.title.trim(),
      description: input.description.trim() || null,
      display_date: input.displayDate.trim() || null,
      sort_value: input.sortValue,
      duration_value: input.durationValue,
      duration_unit: input.durationUnit.trim() || null,
      importance: input.importance,
      location_entity_id: input.locationEntityId || null,
      metadata,
    }).select().single();
    if (error) throw error;
    const event = mapEvent(data as EventRow);
    this.invalidation.projectChanged(projectId);
    return event;
  }

  override async updateEvent(projectId: string, eventId: string, changes: Partial<TimelineEvent>): Promise<TimelineEvent> {
    const has = (key: keyof TimelineEvent): boolean => Object.prototype.hasOwnProperty.call(changes, key);
    const row = {
      title: has('title') ? changes.title?.trim() : undefined,
      description: has('description') ? changes.description?.trim() || null : undefined,
      display_date: has('displayDate') ? changes.displayDate?.trim() || null : undefined,
      sort_value: has('sortValue') ? changes.sortValue : undefined,
      duration_value: has('durationValue') ? changes.durationValue : undefined,
      duration_unit: has('durationUnit') ? changes.durationUnit?.trim() || null : undefined,
      importance: has('importance') ? changes.importance : undefined,
      location_entity_id: has('locationEntityId') ? changes.locationEntityId : undefined,
      document_id: has('documentId') ? changes.documentId : undefined,
      metadata: has('metadata') ? changes.metadata : undefined,
    };
    const clean = Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
    const { data, error } = await supabase
      .from('timeline_events')
      .update(clean)
      .eq('project_id', projectId)
      .eq('id', eventId)
      .select()
      .single();
    if (error) throw error;
    const event = mapEvent(data as EventRow);
    this.invalidation.projectChanged(projectId);
    return event;
  }

  override async removeEvent(projectId: string, eventId: string): Promise<void> {
    const result = await supabase.from('timeline_events').delete()
      .eq('project_id', projectId).eq('id', eventId).select('id').maybeSingle();
    requireMutationRow(result, 'El evento no se eliminó.');
    this.invalidation.projectChanged(projectId);
  }

  override async listParticipations(projectId: string, eventId?: string): Promise<TimelineParticipation[]> {
    let request = supabase
      .from('timeline_event_entities')
      .select('event_id,entity_id,role,metadata')
      .eq('project_id', projectId);
    if (eventId) request = request.eq('event_id', eventId);
    const { data, error } = await request;
    if (error) throw error;
    const rows = (data ?? []) as { event_id: string; entity_id: string; role: string; metadata: Record<string, unknown> }[];
    if (!rows.length) return [];
    const entities = await supabase
      .from('entities')
      .select('id,name,type_key')
      .eq('project_id', projectId)
      .in('id', [...new Set(rows.map(row => row.entity_id))]);
    if (entities.error) throw entities.error;
    const lookup = new Map((entities.data ?? []).map(item => [item.id as string, item]));
    return rows.flatMap(row => {
      const entity = lookup.get(row.entity_id);
      return entity ? [{
        eventId: row.event_id,
        entityId: row.entity_id,
        entityName: entity.name as string,
        entityType: entity.type_key as string,
        role: row.role,
        metadata: row.metadata ?? {},
      }] : [];
    });
  }

  override async addParticipation(
    projectId: string,
    eventId: string,
    entityId: string,
    role: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    const { error } = await supabase.from('timeline_event_entities').insert({
      project_id: projectId,
      event_id: eventId,
      entity_id: entityId,
      role: role.trim().toUpperCase(),
      metadata,
    });
    if (error) throw error;
    this.invalidation.projectChanged(projectId);
  }

  override async removeParticipation(projectId: string, eventId: string, entityId: string, role: string): Promise<void> {
    const result = await supabase
      .from('timeline_event_entities')
      .delete()
      .eq('project_id', projectId)
      .eq('event_id', eventId)
      .eq('entity_id', entityId)
      .eq('role', role)
      .select('event_id')
      .maybeSingle();
    requireMutationRow(result, 'La participación no se eliminó.');
    this.invalidation.projectChanged(projectId);
  }

  override async listStates(projectId: string, eventId?: string): Promise<ContinuityState[]> {
    let request = supabase.from('continuity_states').select('*').eq('project_id', projectId);
    if (eventId) request = request.eq('starts_at_event_id', eventId);
    const { data, error } = await request.order('created_at', { ascending: true });
    if (error) throw error;
    const rows = (data ?? []) as StateRow[];
    const ids = [...new Set(rows.flatMap(row => [row.subject_entity_id, row.value_entity_id]
      .filter((id): id is string => Boolean(id))))];
    const entities = ids.length
      ? await supabase.from('entities').select('id,name').eq('project_id', projectId).in('id', ids)
      : { data: [], error: null };
    if (entities.error) throw entities.error;
    const names = new Map((entities.data ?? []).map(item => [item.id as string, item.name as string]));
    return rows.map(row => ({
      id: row.id,
      projectId: row.project_id,
      subjectEntityId: row.subject_entity_id,
      subjectName: names.get(row.subject_entity_id) ?? 'Entidad',
      propertyKey: row.property_key,
      valueEntityId: row.value_entity_id,
      valueEntityName: row.value_entity_id ? names.get(row.value_entity_id) ?? null : null,
      valueData: row.value_data,
      startsAtEventId: row.starts_at_event_id,
      endsAtEventId: row.ends_at_event_id,
      notes: row.notes,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }));
  }

  override async createState(projectId: string, input: CreateContinuityStateInput): Promise<ContinuityState> {
    const { data, error } = await supabase.from('continuity_states').insert({
      project_id: projectId,
      subject_entity_id: input.subjectEntityId,
      property_key: input.propertyKey,
      value_entity_id: input.valueEntityId || null,
      value_data: input.valueData ?? null,
      starts_at_event_id: input.startsAtEventId,
      ends_at_event_id: input.endsAtEventId || null,
      notes: input.notes?.trim() || null,
    }).select().single();
    if (error) throw error;
    const inserted = data as StateRow;
    const states = await this.listStates(projectId, input.startsAtEventId);
    const state = states.find(item => item.id === inserted.id);
    if (!state) throw new Error('No se pudo recuperar el estado de continuidad creado.');
    this.invalidation.projectChanged(projectId);
    return state;
  }

  override async removeState(projectId: string, stateId: string): Promise<void> {
    const result = await supabase.from('continuity_states').delete()
      .eq('project_id', projectId).eq('id', stateId).select('id').maybeSingle();
    requireMutationRow(result, 'El estado de continuidad no se eliminó.');
    this.invalidation.projectChanged(projectId);
  }

  override async detectIssues(projectId: string): Promise<ContinuityIssue[]> {
    const [events, states, participations] = await Promise.all([
      this.allEvents(projectId),
      this.listStates(projectId),
      this.listParticipations(projectId),
    ]);
    return detectContinuityIssues(events, states, participations);
  }

  private async allEvents(projectId: string): Promise<TimelineEvent[]> {
    const { data, error } = await supabase
      .from('timeline_events')
      .select('*')
      .eq('project_id', projectId)
      .order('sort_value', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true });
    if (error) throw error;
    return ((data ?? []) as EventRow[]).map(mapEvent);
  }
}
