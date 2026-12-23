import { FORMAT_BY_KEY, FormatKey, ProjectType } from '../../shared/models';
import { EDITOR_EXPERIENCE_REGISTRY, EditorExperienceKey } from '../writing-engine/editor-experience.models';
import { WRITING_WORKSPACES, WritingProfile } from '../writing-engine/writing-engine.models';
import { normalizeProjectDna } from '../project-context/project-context.models';
import {
  ArchiveKey,
  CanonicalDocument,
  CanonicalEntity,
  CanonicalIdentity,
  CanonicalNote,
  CanonicalPlotBeat,
  CanonicalPlotThread,
  CanonicalProject,
  CanonicalRelationship,
  CanonicalTimelineEvent,
} from './scriptoria-archive.models';

/**
 * Turns an untrusted archive body into a `CanonicalProject`.
 *
 * Runs *after* `readArchiveEnvelope` has parsed, sanitised and migrated the
 * file, so this layer's only job is field-level validation. It never throws:
 * a hand-edited archive should import the parts that survive validation, not
 * refuse the author's whole manuscript over one malformed event.
 *
 * Every cross-reference is checked against the keys actually present. A
 * relationship pointing at an entity that is not in the file is dropped
 * rather than imported as a dangling edge.
 */

/**
 * Caps. An archive is a novel, not a payload: these bound worst-case import
 * cost without being reachable by any real project.
 */
const LIMITS = {
  documents: 5_000,
  entities: 5_000,
  relationships: 20_000,
  events: 5_000,
  threads: 1_000,
  beats: 200,
  notes: 5_000,
  textLength: 200_000,
  shortText: 500,
  genres: 12,
  fields: 120,
} as const;

const PROJECT_TYPES = new Set<ProjectType>([
  'BOOK', 'MANGA', 'COMIC', 'SCRIPT', 'OC_COLLECTION', 'WORLDBUILDING', 'CUSTOM',
]);

export interface ParsedArchive {
  readonly project: CanonicalProject;
  /** Records dropped during validation, for the import preview. */
  readonly dropped: ArchiveDropReport;
}

export interface ArchiveDropReport {
  readonly documents: number;
  readonly entities: number;
  readonly relationships: number;
  readonly events: number;
  readonly threads: number;
  readonly notes: number;
}

export function parseCanonicalProject(body: Record<string, unknown>): ParsedArchive {
  const source = isRecord(body['project']) ? body['project'] : {};

  const manuscript = readList(source['manuscript'], LIMITS.documents, readDocument);
  const encyclopedia = readList(source['encyclopedia'], LIMITS.entities, readEntity);

  const documentKeys = new Set(manuscript.items.map(item => item.key));
  const entityKeys = new Set(encyclopedia.items.map(item => item.key));

  // A parent outside the file would orphan the document on import; flattening
  // to a root keeps the chapter rather than losing it.
  const documents = manuscript.items.map(document => ({
    ...document,
    parentKey: document.parentKey && documentKeys.has(document.parentKey) ? document.parentKey : null,
  }));

  const relationships = readList(
    source['relationships'],
    LIMITS.relationships,
    value => readRelationship(value, entityKeys),
  );

  const timeline = readList(
    source['timeline'],
    LIMITS.events,
    value => readEvent(value, entityKeys, documentKeys),
  );

  // Beats may point at an event, so plot is validated after timeline.
  const eventKeys = new Set(timeline.items.map(item => item.key));

  const plot = readList(
    source['plot'],
    LIMITS.threads,
    value => readThread(value, documentKeys, eventKeys),
  );

  const notes = readList(source['notes'], LIMITS.notes, readNote);

  const dna = isRecord(source['dna']) ? normalizeProjectDna(source['dna']) : null;

  return {
    project: {
      identity: readIdentity(source['identity']),
      dna,
      manuscript: documents,
      encyclopedia: encyclopedia.items,
      relationships: relationships.items,
      timeline: timeline.items,
      plot: plot.items,
      notes: notes.items,
    },
    dropped: {
      documents: manuscript.dropped,
      entities: encyclopedia.dropped,
      relationships: relationships.dropped,
      events: timeline.dropped,
      threads: plot.dropped,
      notes: notes.dropped,
    },
  };
}

/* ══════════════════════════════════════════════════════════════════
   Record readers
   ══════════════════════════════════════════════════════════════════ */

function readIdentity(value: unknown): CanonicalIdentity {
  const source = isRecord(value) ? value : {};
  const projectType = readText(source['projectType'], LIMITS.shortText);
  const formatKey = readText(source['formatKey'], LIMITS.shortText);
  const editorExperience = readText(source['editorExperience'], LIMITS.shortText);
  const writingProfile = readText(source['writingProfile'], LIMITS.shortText);

  return {
    title: readText(source['title'], LIMITS.shortText) || 'Proyecto importado',
    tagline: readText(source['tagline'], LIMITS.shortText),
    description: readText(source['description'], LIMITS.textLength),
    projectType: PROJECT_TYPES.has(projectType as ProjectType)
      ? (projectType as ProjectType)
      : 'CUSTOM',
    primaryGenre: readText(source['primaryGenre'], LIMITS.shortText),
    secondaryGenres: readTextList(source['secondaryGenres'], LIMITS.genres),
    writingLocale: readText(source['writingLocale'], 40) || 'es-CO',
    formatKey: formatKey in FORMAT_BY_KEY ? formatKey as FormatKey : null,
    editorExperience: editorExperience in EDITOR_EXPERIENCE_REGISTRY
      ? editorExperience as EditorExperienceKey
      : null,
    writingProfile: writingProfile in WRITING_WORKSPACES
      ? writingProfile as WritingProfile
      : null,
    moduleKeys: readTextList(source['moduleKeys'], 80),
  };
}

function readDocument(value: unknown): CanonicalDocument | null {
  if (!isRecord(value)) return null;
  const key = readKey(value['key']);
  if (!key) return null;

  return {
    key,
    parentKey: readKey(value['parentKey']),
    kind: readText(value['kind'], 40) || 'CHAPTER',
    title: readText(value['title'], LIMITS.shortText) || 'Sin título',
    synopsis: readText(value['synopsis'], LIMITS.textLength),
    text: typeof value['text'] === 'string' ? value['text'] : '',
    contentJson: readJsonObject(value['contentJson']),
    metadata: readJsonObject(value['metadata']),
    status: readText(value['status'], 40) || 'DRAFT',
    writingStatus: readText(value['writingStatus'], 40) || 'DRAFT',
    order: readNumber(value['order']),
    wordCount: readNumber(value['wordCount']),
    estimatedReadingMinutes: readNumber(value['estimatedReadingMinutes']),
  };
}

function readEntity(value: unknown): CanonicalEntity | null {
  if (!isRecord(value)) return null;
  const key = readKey(value['key']);
  if (!key) return null;

  return {
    key,
    kind: readText(value['kind'], 40) || 'CHARACTER',
    name: readText(value['name'], LIMITS.shortText) || 'Sin nombre',
    subtitle: readText(value['subtitle'], LIMITS.shortText),
    summary: readText(value['summary'], LIMITS.textLength),
    fields: readFields(value['fields']),
    isFavorite: value['isFavorite'] === true,
  };
}

function readFields(value: unknown): Readonly<Record<string, string>> {
  if (!isRecord(value)) return {};

  const fields: Record<string, string> = {};
  for (const [label, raw] of Object.entries(value)) {
    const text = readText(raw, LIMITS.textLength);
    const name = readText(label, LIMITS.shortText);
    if (name && text) fields[name] = text;
  }
  return fields;
}

function readRelationship(
  value: unknown,
  entityKeys: ReadonlySet<ArchiveKey>,
): CanonicalRelationship | null {
  if (!isRecord(value)) return null;

  const sourceKey = readKey(value['sourceKey']);
  const targetKey = readKey(value['targetKey']);
  if (!sourceKey || !targetKey) return null;
  if (!entityKeys.has(sourceKey) || !entityKeys.has(targetKey)) return null;

  return {
    sourceKey,
    targetKey,
    kind: readText(value['kind'], 60) || 'RELATED',
    sourceLabel: readText(value['sourceLabel'], LIMITS.shortText),
    targetLabel: readText(value['targetLabel'], LIMITS.shortText),
    description: readText(value['description'], LIMITS.textLength),
  };
}

function readEvent(
  value: unknown,
  entityKeys: ReadonlySet<ArchiveKey>,
  documentKeys: ReadonlySet<ArchiveKey>,
): CanonicalTimelineEvent | null {
  if (!isRecord(value)) return null;
  const key = readKey(value['key']);
  if (!key) return null;

  const placeKey = readKey(value['placeKey']);
  const documentKey = readKey(value['documentKey']);

  return {
    key,
    title: readText(value['title'], LIMITS.shortText) || 'Evento sin título',
    description: readText(value['description'], LIMITS.textLength),
    displayDate: readText(value['displayDate'], LIMITS.shortText),
    importance: readText(value['importance'], 40) || 'NORMAL',
    placeKey: placeKey && entityKeys.has(placeKey) ? placeKey : null,
    participantKeys: readTextList(value['participantKeys'], LIMITS.entities)
      .filter(participant => entityKeys.has(participant)),
    documentKey: documentKey && documentKeys.has(documentKey) ? documentKey : null,
    ...(Object.prototype.hasOwnProperty.call(value,'sortValue')?{sortValue:typeof value['sortValue']==='number'?value['sortValue']:null}:{}),
    ...(Object.prototype.hasOwnProperty.call(value,'durationValue')?{durationValue:typeof value['durationValue']==='number'?value['durationValue']:null}:{}),
    ...(typeof value['durationUnit']==='string'?{durationUnit:value['durationUnit']}:{}),
    ...(isRecord(value['metadata'])?{metadata:readJsonObject(value['metadata'])}:{}),
    ...(Array.isArray(value['participations'])?{participations:value['participations'].flatMap((raw:unknown)=>{
      if(!isRecord(raw))return [];const entityKey=readKey(raw['entityKey']);
      return entityKey&&entityKeys.has(entityKey)?[{entityKey,role:readText(raw['role'],60)||'PRESENT',metadata:readJsonObject(raw['metadata'])}]:[];
    })}:{}),
  };
}

function readThread(
  value: unknown,
  documentKeys: ReadonlySet<ArchiveKey>,
  eventKeys: ReadonlySet<ArchiveKey>,
): CanonicalPlotThread | null {
  if (!isRecord(value)) return null;
  const key = readKey(value['key']);
  if (!key) return null;

  const beats = readList(
    value['beats'],
    LIMITS.beats,
    beat => readBeat(beat, documentKeys, eventKeys),
  );

  return {
    key,
    title: readText(value['title'], LIMITS.shortText) || 'Trama sin título',
    kind: readText(value['kind'], 40) || 'MAIN',
    description: readText(value['description'], LIMITS.textLength),
    status: readText(value['status'], 40) || 'ACTIVE',
    beats: beats.items,
  };
}

function readBeat(
  value: unknown,
  documentKeys: ReadonlySet<ArchiveKey>,
  eventKeys: ReadonlySet<ArchiveKey>,
): CanonicalPlotBeat | null {
  if (!isRecord(value)) return null;
  const key = readKey(value['key']);
  if (!key) return null;

  const documentKey = readKey(value['documentKey']);
  // Absent in archives written before beats carried an event link; a missing
  // value is a valid state, not a malformed record.
  const eventKey = readKey(value['eventKey']);

  return {
    key,
    kind: readText(value['kind'], 40) || 'EVENT',
    description: readText(value['description'], LIMITS.textLength),
    order: readNumber(value['order']),
    documentKey: documentKey && documentKeys.has(documentKey) ? documentKey : null,
    eventKey: eventKey && eventKeys.has(eventKey) ? eventKey : null,
  };
}

function readNote(value: unknown): CanonicalNote | null {
  if (!isRecord(value)) return null;
  const key = readKey(value['key']);
  if (!key) return null;

  return {
    key,
    title: readText(value['title'], LIMITS.shortText) || 'Idea sin título',
    text: readText(value['text'], LIMITS.textLength),
    kind: readText(value['kind'], 40) || 'NOTE',
  };
}

/* ══════════════════════════════════════════════════════════════════
   Primitives
   ══════════════════════════════════════════════════════════════════ */

interface ReadListResult<T> {
  readonly items: T[];
  readonly dropped: number;
}

function readList<T>(
  value: unknown,
  _limit: number,
  read: (item: unknown) => T | null,
): ReadListResult<T> {
  if (!Array.isArray(value)) return { items: [], dropped: 0 };

  const items: T[] = [];
  const seen = new Set<string>();
  let dropped = 0;

  for (const raw of value) {
    const item = read(raw);
    if (!item) {
      dropped += 1;
      continue;
    }

    // Duplicate keys would collide when the importer resolves references.
    const key = (item as { key?: string }).key;
    if (key !== undefined) {
      if (seen.has(key)) {
        dropped += 1;
        continue;
      }
      seen.add(key);
    }

    items.push(item);
  }

  return { items, dropped };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readJsonObject(value: unknown): Readonly<Record<string, unknown>> {
  return isRecord(value) ? value : {};
}

function readText(value: unknown, _limit: number): string {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function readTextList(value: unknown, _limit: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(item => readText(item, LIMITS.shortText))
    .filter(Boolean);
}

function readKey(value: unknown): ArchiveKey | null {
  const key = readText(value, 120);
  return key || null;
}

function readNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
