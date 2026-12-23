import { ProjectDna } from '../project-context/project-context.models';
import {
  ProjectExportBundle,
  ProjectExportDocument,
  ProjectExportEntity,
  orderedManuscript,
} from '../export/project-export.models';
import {
  ArchiveKey,
  CanonicalDocument,
  CanonicalEntity,
  CanonicalIdentity,
  CanonicalNote,
  CanonicalPlotThread,
  CanonicalProject,
  CanonicalRelationship,
  CanonicalTimelineEvent,
  SCRIPTORIA_ARCHIVE_FORMAT,
  SCRIPTORIA_ARCHIVE_VERSION,
  ScriptoriaArchive,
  assertArchiveIntegrity,
  sanitizeArchiveValue,
} from './scriptoria-archive.models';

/**
 * Serialises a loaded project into the canonical textual archive.
 *
 * The one job that matters here is **severing the archive from the
 * database**: every UUID is replaced by a positional `ArchiveKey`, and every
 * cross-reference is rewritten to point at those keys. What comes out
 * describes the work; what goes in described a schema.
 *
 * Anything binary or credential-shaped is dropped rather than emptied — an
 * archive with a `storage_path: null` still teaches the next reader that the
 * format once carried storage paths.
 */

export interface ArchiveSerializationInput {
  readonly bundle: ProjectExportBundle;
  readonly dna: ProjectDna | null;
  readonly appVersion: string;
}

export function buildArchive(input: ArchiveSerializationInput): ScriptoriaArchive {
  const archive: ScriptoriaArchive = {
    manifest: {
      format: SCRIPTORIA_ARCHIVE_FORMAT,
      formatVersion: SCRIPTORIA_ARCHIVE_VERSION,
      createdAt: new Date().toISOString(),
      appVersion: input.appVersion,
      projectType: input.bundle.project.projectType,
      writingLocale: input.bundle.project.writingLocale ?? 'es-CO',
    },
    project: toCanonicalProject(input.bundle, input.dna),
  };
  assertArchiveIntegrity(archive);
  return archive;
}

export function toCanonicalProject(
  bundle: ProjectExportBundle,
  dna: ProjectDna | null,
): CanonicalProject {
  // Manuscript order is the archive's order: it is the sequence a reader
  // would encounter, and it is stable across exports in a way `position`
  // alone is not once documents have been reordered.
  const manuscript = orderedManuscript(bundle.documents);
  const documentKeys = new Map<string, ArchiveKey>(
    manuscript.map(({ document }, index) => [document.id, `d${index + 1}`]),
  );

  const entities = [...bundle.entities].sort(byName);
  const entityKeys = new Map<string, ArchiveKey>(
    entities.map((entity, index) => [entity.id, `e${index + 1}`]),
  );

  const threads = [...bundle.plot.threads].sort((a, b) => a.position - b.position);
  const threadKeys = new Map<string, ArchiveKey>(
    threads.map((thread, index) => [thread.id, `t${index + 1}`]),
  );

  // Event keys are assigned before plot is built, because beats reference
  // events. Deriving them twice would be a silent source of drift.
  const orderedEvents = [...bundle.timeline.events]
    .sort((a, b) => (a.sort_value ?? 0) - (b.sort_value ?? 0));
  const eventKeys = new Map<string, ArchiveKey>(
    orderedEvents.map((event, index) => [event.id, `v${index + 1}`]),
  );

  return {
    identity: toIdentity(bundle),
    dna,
    manuscript: manuscript.map(({ document }) =>
      toCanonicalDocument(document, documentKeys),
    ),
    encyclopedia: entities.map(entity => toCanonicalEntity(entity, entityKeys, bundle)),
    relationships: bundle.relations.entities.flatMap(relation => {
      const sourceKey = entityKeys.get(relation.source_entity_id);
      const targetKey = entityKeys.get(relation.target_entity_id);
      // A relation whose endpoint was deleted is not portable; keeping it
      // would import a dangling edge into a fresh project.
      if (!sourceKey || !targetKey) return [];
      return [{
        sourceKey,
        targetKey,
        kind: text(relation.relation_type),
        sourceLabel: text(relation.source_label),
        targetLabel: text(relation.target_label),
        description: text(relation.description),
      } satisfies CanonicalRelationship];
    }),
    timeline: toTimeline(bundle, orderedEvents, eventKeys, entityKeys, documentKeys),
    plot: toPlot(bundle, threads, threadKeys, documentKeys, eventKeys),
    notes: bundle.ideas.map((idea, index) => ({
      key: `n${index + 1}`,
      title: text(idea.title) || 'Idea sin título',
      text: text(idea.content),
      kind: text(idea.idea_type),
    } satisfies CanonicalNote)),
  };
}

function toIdentity(bundle: ProjectExportBundle): CanonicalIdentity {
  const project = bundle.project;
  return {
    title: text(project.title) || 'Proyecto sin título',
    tagline: text(project.tagline),
    description: text(project.description),
    projectType: project.projectType,
    primaryGenre: text(project.primaryGenre),
    secondaryGenres: (project.secondaryGenres ?? []).map(text).filter(Boolean),
    writingLocale: project.writingLocale ?? 'es-CO',
    formatKey: project.formatKey ?? null,
    editorExperience: project.editorExperience ?? null,
    writingProfile: project.writingProfile ?? null,
    moduleKeys: bundle.modules.map(module => module.key),
  };
}

function toCanonicalDocument(
  document: ProjectExportDocument,
  keys: ReadonlyMap<string, ArchiveKey>,
): CanonicalDocument {
  const key = keys.get(document.id) ?? document.id;
  const parentKey = document.parent_id ? keys.get(document.parent_id) ?? null : null;

  return {
    key,
    // Self-parenting or a parent outside the manuscript would produce a cycle
    // the importer would have to unpick; flatten it here instead.
    parentKey: parentKey === key ? null : parentKey,
    kind: text(document.document_type),
    title: text(document.title) || 'Sin título',
    synopsis: text(document.summary),
    text: document.plain_text ?? '',
    contentJson: archiveJson(document.content_json),
    metadata: archiveJson(document.metadata),
    status: text(document.status),
    writingStatus: text(document.writing_status),
    order: Number.isFinite(document.position) ? document.position : 0,
    wordCount: Number.isFinite(document.word_count) ? document.word_count : 0,
    estimatedReadingMinutes: Number.isFinite(document.estimated_reading_minutes)
      ? document.estimated_reading_minutes
      : 0,
  };
}

function toCanonicalEntity(
  entity: ProjectExportEntity,
  keys: ReadonlyMap<string, ArchiveKey>,
  bundle: ProjectExportBundle,
): CanonicalEntity {
  return {
    key: keys.get(entity.id) ?? entity.id,
    kind: text(entity.type_key),
    name: text(entity.name) || 'Sin nombre',
    subtitle: text(entity.subtitle),
    summary: text(entity.summary),
    fields: flattenFields(entity, bundle),
    isFavorite: Boolean(entity.is_favorite),
  };
}

/**
 * Flattens an entity's `data` JSONB into label→text pairs.
 *
 * Labels come from the project's own field definitions so the archive stays
 * readable years later, when `field_key` slugs mean nothing to anyone. Values
 * that are not text (media ids, nested objects) are dropped: this is a text
 * archive, and a dangling media id would import as a broken reference.
 */
function flattenFields(
  entity: ProjectExportEntity,
  bundle: ProjectExportBundle,
): Readonly<Record<string, string>> {
  const labels = new Map(
    bundle.definitions.fields
      .filter(field => field.entity_type_id === entity.entity_type_id)
      .map(field => [field.field_key, field.label || field.field_key]),
  );

  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(entity.data ?? {})) {
    const readable = readableValue(value);
    if (!readable) continue;
    fields[labels.get(key) ?? key] = readable;
  }
  return fields;
}

function readableValue(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value.map(readableValue).filter(Boolean).join(', ');
  }
  return '';
}

function toTimeline(
  bundle: ProjectExportBundle,
  orderedEvents: readonly ProjectExportBundle['timeline']['events'][number][],
  eventKeys: ReadonlyMap<string, ArchiveKey>,
  entityKeys: ReadonlyMap<string, ArchiveKey>,
  documentKeys: ReadonlyMap<string, ArchiveKey>,
): readonly CanonicalTimelineEvent[] {
  const participantsByEvent = new Map<string, ArchiveKey[]>();
  for (const row of bundle.timeline.participations) {
    const eventId = typeof row['event_id'] === 'string' ? row['event_id']
      : typeof row['timeline_event_id'] === 'string' ? row['timeline_event_id'] : '';
    const entityId = typeof row['entity_id'] === 'string' ? row['entity_id'] : '';
    const key = entityKeys.get(entityId);
    if (!eventId || !key) continue;
    participantsByEvent.set(eventId, [...(participantsByEvent.get(eventId) ?? []), key]);
  }

  return orderedEvents.map(event => ({
    key: eventKeys.get(event.id) ?? event.id,
    title: text(event.title) || 'Evento sin título',
    description: text(event.description),
    displayDate: text(event.display_date),
    importance: text(event.importance),
    placeKey: event.location_entity_id ? entityKeys.get(event.location_entity_id) ?? null : null,
    participantKeys: participantsByEvent.get(event.id) ?? [],
    documentKey: event.document_id ? documentKeys.get(event.document_id) ?? null : null,
    sortValue:event.sort_value,durationValue:event.duration_value,durationUnit:event.duration_unit??'',metadata:archiveJson(event.metadata),
    participations:bundle.timeline.participations.filter(row=>(row['event_id']??row['timeline_event_id'])===event.id).flatMap(row=>{
      const key=entityKeys.get(String(row['entity_id']));
      return key?[{entityKey:key,role:typeof row['role']==='string'?row['role']:'PRESENT',metadata:archiveJson(row['metadata'])}]:[];
    }),
  } satisfies CanonicalTimelineEvent));
}

function toPlot(
  bundle: ProjectExportBundle,
  threads: readonly ProjectExportBundle['plot']['threads'][number][],
  threadKeys: ReadonlyMap<string, ArchiveKey>,
  documentKeys: ReadonlyMap<string, ArchiveKey>,
  eventKeys: ReadonlyMap<string, ArchiveKey>,
): readonly CanonicalPlotThread[] {
  return threads.map(thread => {
    const beats = bundle.plot.beats
      .filter(beat => beat.story_thread_id === thread.id)
      .sort((a, b) => a.position - b.position);

    return {
      key: threadKeys.get(thread.id) ?? thread.id,
      title: text(thread.title) || 'Trama sin título',
      kind: text(thread.thread_type),
      description: text(thread.description),
      status: text(thread.status),
      beats: beats.map((beat, index) => ({
        key: `${threadKeys.get(thread.id) ?? thread.id}-b${index + 1}`,
        kind: text(beat.beat_type),
        description: text(beat.description),
        order: index,
        documentKey: beat.document_id ? documentKeys.get(beat.document_id) ?? null : null,
        eventKey: beat.timeline_event_id ? eventKeys.get(beat.timeline_event_id) ?? null : null,
      })),
    } satisfies CanonicalPlotThread;
  });
}

function byName(first: { name: string }, second: { name: string }): number {
  return first.name.localeCompare(second.name, 'es');
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function archiveJson(value: unknown): Readonly<Record<string, unknown>> {
  // This object will live inside a document. Start below the authority layer
  // so narrative keys such as `role` survive; credential-shaped keys are
  // still stripped at every depth.
  const sanitized = sanitizeArchiveValue(value, 3);
  return typeof sanitized === 'object' && sanitized !== null && !Array.isArray(sanitized)
    ? sanitized as Record<string, unknown>
    : {};
}
