import { Injectable, inject } from '@angular/core';

import { ProjectRepository, SessionService, supabase } from '../../core/services';
import {
  ContextRef,
  ContextualPin,
  EntityBacklinks,
  NarrativeBacklink,
  PinScope,
  ProjectDna,
  ProjectHealthReport,
  SceneMemory,
  contextualPinsStorageKey,
  normalizeProjectDna,
  sortBacklinks,
  documentAppearanceOrder,
} from '../../domains/project-context/project-context.models';
import { ProjectContextRepository } from '../repositories/project-context.repository';
import { buildHealthReport } from './project-health.aggregation';

/**
 * Supabase implementation of the Project Context Engine reads.
 *
 * Every method here aggregates on the server side of the wire: counts come
 * back as counts, and joins come back joined. Reconstructing backlinks for a
 * character who appears in ninety scenes by downloading ninety documents is
 * exactly what this port exists to prevent.
 *
 * Pins are the one exception — they are device-local and temporary by design
 * (§11.3), so they never touch the network at all.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseProjectContextRepository extends ProjectContextRepository {
  private readonly projects = inject(ProjectRepository);
  private readonly sessions = inject(SessionService);

  /* ── Project DNA ──────────────────────────────────────────────── */

  async getProjectDna(projectId: string): Promise<ProjectDna> {
    const config = await this.projects.readConfig(projectId);
    return normalizeProjectDna(config['projectDna']);
  }

  async saveProjectDna(projectId: string, dna: ProjectDna): Promise<ProjectDna> {
    const next = normalizeProjectDna({ ...dna, updatedAt: new Date().toISOString() });
    await this.projects.mergeConfig(projectId, { projectDna: next });
    return next;
  }

  /* ── Narrative backlinks ──────────────────────────────────────── */

  /**
   * Explicit relationships only, per §6.1. Three sources, each one something
   * the author created deliberately:
   *
   *  - `document_entity_links`  the entity appears in / is mentioned in a doc
   *  - `entity_relations`       the author connected two entities
   *  - `timeline_event_entities` the entity participates in an event
   *
   * Nothing here is inferred, so everything returns `confidence: 'LINKED'`.
   * Textual detection is a later, additive pass that must mark its own
   * findings `DETECTED`.
   */
  async getEntityBacklinks(projectId: string, entityId: string): Promise<EntityBacklinks> {
    const [subject, documentLinks, relations, participations] = await Promise.all([
      this.entityRef(projectId, entityId),
      supabase
        .from('document_entity_links')
        .select('id,role:link_role,documents!inner(id,title,document_type,parent_id,project_id,position)')
        .eq('entity_id', entityId)
        .eq('documents.project_id', projectId)
        .limit(200),
      supabase
        .from('entity_relations')
        .select('id,relation_type,source_label,target_label,source_entity_id,target_entity_id')
        .eq('project_id', projectId)
        .or(`source_entity_id.eq.${entityId},target_entity_id.eq.${entityId}`)
        .limit(200),
      supabase
        .from('timeline_event_entities')
        .select('role,timeline_events!inner(id,title,display_date,project_id)')
        .eq('entity_id', entityId)
        .eq('timeline_events.project_id', projectId)
        .limit(200),
    ]);

    for(const result of [documentLinks,relations,participations])if(result.error)throw result.error;
    const appearances=(documentLinks.data??[]).flatMap(row=>{const document=normalizeJoin((row as DocumentLinkRow).documents);return document?[document]:[];});
    const links: NarrativeBacklink[] = [];
    let appearsIn = 0;
    let mentionedIn = 0;

    for (const row of (documentLinks.data ?? []) as DocumentLinkRow[]) {
      const document = normalizeJoin(row.documents);
      if (!document) continue;

      const mentioned = row.role === 'MENTIONED';
      if (mentioned) mentionedIn += 1;
      else appearsIn += 1;

      links.push({
        target: {
          kind: 'DOCUMENT',
          id: document.id,
          label: document.title,
          route: ['/projects', projectId, 'documents', document.id],
        },
        relation: mentioned ? 'MENTIONED_IN' : 'APPEARS_IN',
        confidence: 'LINKED',
        context: readableType(document.document_type),
        occurredAt: null,
      });
    }

    const otherIds = new Set<string>();
    for (const row of (relations.data ?? []) as RelationRow[]) {
      const otherId = row.source_entity_id === entityId ? row.target_entity_id : row.source_entity_id;
      otherIds.add(otherId);
    }

    const names = await this.entityNames(projectId, [...otherIds]);
    for (const row of (relations.data ?? []) as RelationRow[]) {
      const outgoing = row.source_entity_id === entityId;
      const otherId = outgoing ? row.target_entity_id : row.source_entity_id;
      const name = names.get(otherId);
      if (!name) continue;

      links.push({
        target: {
          kind: 'ENTITY',
          id: otherId,
          label: name,
          route: ['/projects', projectId, 'characters', otherId],
        },
        relation: 'RELATED_TO',
        confidence: 'LINKED',
        context: (outgoing ? row.source_label : row.target_label) || readableType(row.relation_type),
        occurredAt: null,
      });
    }

    for (const row of (participations.data ?? []) as ParticipationRow[]) {
      const event = normalizeJoin(row.timeline_events);
      if (!event) continue;

      links.push({
        target: {
          kind: 'TIMELINE_EVENT',
          id: event.id,
          label: event.title,
          route: ['/projects', projectId, 'timeline', event.id],
        },
        relation: 'PARTICIPATES_IN',
        confidence: 'LINKED',
        context: event.display_date || 'Cronología',
        occurredAt: null,
      });
    }

    return {
      subject,
      links: sortBacklinks(links),
      appearsInCount: appearsIn,
      mentionedInCount: mentionedIn,
      appearanceOrder:documentAppearanceOrder(projectId,appearances,(documentLinks.data?.length??0)>=200),
      partial:[documentLinks,relations,participations].some(result=>(result.data?.length??0)>=200),
      generatedAt: new Date().toISOString(),
    };
  }

  /* ── Scene memory ─────────────────────────────────────────────── */

  async getSceneMemory(projectId: string, documentId: string): Promise<SceneMemory | null> {
    const { data, error } = await supabase
      .from('documents')
      .select('id,title,summary,parent_id,position,document_type,metadata,updated_at')
      .eq('project_id', projectId)
      .eq('id', documentId)
      .maybeSingle();

    if (error || !data) return null;
    const document = data as DocumentRow;

    const [links, previous, openMarks] = await Promise.all([
      supabase
        .from('document_entity_links')
        // `role:link_role` y no `role` a secas: la columna se llama `link_role`
        // en el esquema, y pedirla mal devolvía 400 en cada carga. El fallo era
        // mudo —la memoria de escena simplemente no listaba a nadie— y así
        // llevaba desde que se escribió.
        .select('role:link_role,entities!inner(id,name,type_key)')
        .eq('document_id', documentId)
        .limit(40),
      this.previousDocument(projectId, document),
      supabase
        .from('document_revision_marks')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .eq('document_id', documentId)
        .eq('status', 'OPEN'),
    ]);

    const characters: ContextRef[] = [];
    if(links.error)throw links.error;
    if(openMarks.error)throw openMarks.error; // Unknown is not zero open revisions.
    const references:NonNullable<SceneMemory['references']>[number][]=[];
    let povEntity: ContextRef | null = null;
    let place: ContextRef | null = null;

    for (const row of (links.data ?? []) as EntityLinkRow[]) {
      const entity = normalizeJoin(row.entities);
      if (!entity) continue;

      const ref: ContextRef = {
        kind: 'ENTITY',
        id: entity.id,
        label: entity.name,
        route: ['/projects', projectId, refWorkspace(entity.type_key), entity.id],
      };
      if(!references.some(item=>item.ref.id===entity.id))references.push({ref,typeKey:entity.type_key,role:row.role});

      if (row.role === 'POV') povEntity = ref;
      else if (row.role === 'LOCATION') place = ref;
      else if (entity.type_key === 'CHARACTER') characters.push(ref);
    }

    const metadata = (document.metadata ?? {}) as Record<string, unknown>;

    return {
      document: {
        kind: 'DOCUMENT',
        id: document.id,
        label: document.title,
        route: ['/projects', projectId, 'documents', document.id],
      },
      povEntity,
      place,
      characters,
      references,
      partial:(links.data?.length??0)>=40,
      objective: readText(metadata['objective']),
      previousScene: previous
        ? {
            kind: 'DOCUMENT',
            id: previous.id,
            label: previous.title,
            route: ['/projects', projectId, 'documents', previous.id],
          }
        : null,
      previousSceneSummary: previous?.summary?.trim() ?? '',
      previousSceneUpdatedAt: previous?.updated_at ?? null,
      notes: readNotes(metadata['notes']),
      openRevisionMarks: openMarks.count ?? 0,
      lastEditedAt: document.updated_at,
    };
  }

  /* ── Project health ───────────────────────────────────────────── */

  async getProjectHealth(projectId: string): Promise<ProjectHealthReport> {
    return buildHealthReport(projectId, await this.projects.readConfig(projectId));
  }

  /* ── Contextual pins (device-local) ───────────────────────────── */

  async listPins(projectId: string, scope: PinScope, ownerId: string): Promise<ContextualPin[]> {
    const storageKey = contextualPinsStorageKey(this.sessions.user()?.id ?? null);
    return readPins(storageKey).filter(
      pin => pin.scope === scope && pin.ownerId === ownerId && pinProject(pin) === projectId,
    );
  }

  async addPin(
    projectId: string,
    pin: Omit<ContextualPin, 'id' | 'pinnedAt'>,
  ): Promise<ContextualPin> {
    const storageKey = contextualPinsStorageKey(this.sessions.user()?.id ?? null);
    const created: ContextualPin = {
      ...pin,
      id: crypto.randomUUID(),
      pinnedAt: new Date().toISOString(),
    };

    writePins([...readPins(storageKey).filter(item => item.id !== created.id), tagProject(created, projectId)], storageKey);
    return created;
  }

  async removePin(projectId: string, pinId: string): Promise<void> {
    const storageKey = contextualPinsStorageKey(this.sessions.user()?.id ?? null);
    writePins(readPins(storageKey).filter(pin => pin.id !== pinId), storageKey);
  }

  /* ── Helpers ──────────────────────────────────────────────────── */

  private async entityRef(projectId: string, entityId: string): Promise<ContextRef> {
    const { data } = await supabase
      .from('entities')
      .select('id,name,type_key')
      .eq('project_id', projectId)
      .eq('id', entityId)
      .maybeSingle();

    const row = data as { id: string; name: string; type_key: string } | null;
    return {
      kind: 'ENTITY',
      id: entityId,
      label: row?.name ?? 'Ficha',
      route: ['/projects', projectId, refWorkspace(row?.type_key ?? 'CHARACTER'), entityId],
    };
  }

  private async entityNames(
    projectId: string,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    if (!ids.length) return new Map();

    const { data } = await supabase
      .from('entities')
      .select('id,name')
      .eq('project_id', projectId)
      .in('id', [...ids]);

    return new Map(((data ?? []) as { id: string; name: string }[]).map(row => [row.id, row.name]));
  }

  /**
   * The document immediately before this one among its siblings — what
   * "escena anterior" means to a writer. Ordering by `position` matches the
   * manuscript tree rather than edit history.
   */
  private async previousDocument(
    projectId: string,
    document: DocumentRow,
  ): Promise<DocumentRow | null> {
    let query = supabase
      .from('documents')
      .select('id,title,summary,parent_id,position,document_type,metadata,updated_at')
      .eq('project_id', projectId)
      .eq('document_type', document.document_type)
      .lt('position', document.position)
      .neq('status', 'TRASHED')
      .order('position', { ascending: false })
      .limit(1);

    query = document.parent_id
      ? query.eq('parent_id', document.parent_id)
      : query.is('parent_id', null);

    const { data } = await query.maybeSingle();
    return (data as DocumentRow | null) ?? null;
  }
}

/* ══════════════════════════════════════════════════════════════════
   Row shapes + helpers
   ══════════════════════════════════════════════════════════════════ */

interface DocumentRow {
  id: string;
  title: string;
  summary: string | null;
  parent_id: string | null;
  position: number;
  document_type: string;
  metadata: Record<string, unknown> | null;
  updated_at: string;
}

interface DocumentLinkRow {
  id: string;
  role: string;
  documents: JoinedDocument | JoinedDocument[] | null;
}

interface JoinedDocument {
  id: string;
  title: string;
  document_type: string;
  parent_id: string | null;
  project_id: string;
  position?:number;
}

interface RelationRow {
  id: string;
  relation_type: string;
  source_label: string;
  target_label: string | null;
  source_entity_id: string;
  target_entity_id: string;
}

interface ParticipationRow {
  role: string;
  timeline_events: JoinedEvent | JoinedEvent[] | null;
}

interface JoinedEvent {
  id: string;
  title: string;
  display_date: string | null;
  project_id: string;
}

interface EntityLinkRow {
  role: string;
  entities: JoinedEntity | JoinedEntity[] | null;
}

interface JoinedEntity {
  id: string;
  name: string;
  type_key: string;
}

/**
 * PostgREST returns an embedded relation as an object or a single-element
 * array depending on how it infers cardinality. Normalising here keeps that
 * quirk out of every call site.
 */
function normalizeJoin<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function refWorkspace(typeKey: string): string {
  return typeKey.toUpperCase() === 'CHARACTER' ? 'characters' : 'worldbuilding';
}

function readableType(value: string): string {
  return value.replaceAll('_', ' ').toLocaleLowerCase('es');
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readNotes(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(readText).filter(Boolean).slice(0, 8);
  const single = readText(value);
  return single ? [single] : [];
}

/* ── Pin storage (device-local, temporary by design) ─────────────── */

interface StoredPin extends ContextualPin {
  readonly projectId?: string;
}

function readPins(storageKey: string): StoredPin[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(parsed) ? parsed as StoredPin[] : [];
  } catch {
    return [];
  }
}

function writePins(pins: readonly StoredPin[], storageKey: string): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(pins));
  } catch {
    /* private mode — pins simply do not outlive the tab */
  }
}

function tagProject(pin: ContextualPin, projectId: string): StoredPin {
  return { ...pin, projectId };
}

function pinProject(pin: StoredPin): string {
  return pin.projectId ?? '';
}
