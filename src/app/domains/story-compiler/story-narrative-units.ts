import type { ContinuityContext } from '../continuity/continuity.models';
import { timelineNarrativeMode, type TimelineEvent } from '../timeline/timeline.models';

export type StoryNarrativeUnitKind =
  | 'CHAPTER'
  | 'SCENE'
  | 'PAGE'
  | 'PANEL'
  | 'WEBTOON_PANEL'
  | 'ACT'
  | 'SEQUENCE'
  | 'DOCUMENT';

export interface StoryNarrativeUnit {
  readonly id: string;
  readonly projectId: string;
  readonly sourceDocumentId: string;
  readonly sourceUnitId: string | null;
  readonly documentType: string;
  readonly kind: StoryNarrativeUnitKind;
  readonly parentDocumentId: string | null;
  /** Presentation hierarchy only; never interpreted as world chronology. */
  readonly presentationOrder: readonly number[];
  readonly temporalReferences: readonly {
    readonly eventId: string;
    readonly displayDate: string | null;
    readonly sortValue: number | null;
    readonly narrativeMode: string;
  }[];
  /** Author-linked roles, not a claim that an entity is physically present. */
  readonly participants: readonly {
    readonly entityId: string;
    readonly roles: readonly string[];
    readonly provenance: 'DOCUMENT_ENTITY_LINK' | 'MANGA_CAST_LINK';
  }[];
  readonly declaredVoice: string | null;
  readonly content: readonly {
    readonly field: string;
    readonly text: string;
    readonly provenance: string;
  }[];
  readonly sourceVersion: number | null;
  readonly sourceUpdatedAt: string | null;
  readonly sourceLocations: readonly string[];
}

export interface StoryNarrativeUnitCoverage {
  readonly available: boolean;
  /** Whether all rows within the supported, bounded adapter surface were read; not semantic completeness. */
  readonly complete: boolean;
  readonly totalDocuments: number;
  readonly projectedDocuments: number;
  readonly projectedUnits: number;
  readonly truncated: boolean;
  readonly limitations: readonly string[];
}

export interface StoryNarrativeSourcesPayload {
  readonly projectId?: unknown;
  readonly documents?: unknown;
  readonly totalDocuments?: unknown;
  readonly truncated?: unknown;
}

const MAX_DOCUMENTS = 250;
const MAX_WEBTOON_ITEMS_PER_DOCUMENT = 24;
const MAX_NARRATIVE_UNITS = 2_500;
const MAX_TEXT_LENGTH = 2_000;
const NARRATIVE_SEQUENCE_KINDS = new Set(['PANEL', 'CLIFFHANGER', 'TRANSITION']);

/** Pure, lossy-by-design read adapter. Original document metadata is untouched. */
export function adaptStoryNarrativeSources(
  payload: StoryNarrativeSourcesPayload,
  expectedProjectId: string,
  timelineEvents: readonly TimelineEvent[],
  allowedEntityIds: ReadonlySet<string> = new Set(),
  fullManifest = false,
): { readonly units: readonly StoryNarrativeUnit[]; readonly coverage: StoryNarrativeUnitCoverage } {
  const rawDocuments = records(payload.documents);
  const documents = rawDocuments
    .filter(document => text(document['projectId']) === expectedProjectId && text(document['id']) && text(document['status']) !== 'TRASHED')
    .slice(0, fullManifest ? rawDocuments.length : MAX_DOCUMENTS);
  const maxUnits=fullManifest?Number.MAX_SAFE_INTEGER:MAX_NARRATIVE_UNITS;
  const maxSequenceItems=fullManifest?Number.MAX_SAFE_INTEGER:MAX_WEBTOON_ITEMS_PER_DOCUMENT;
  const byId = new Map(documents.map(document => [text(document['id']), document]));
  const orderCache = new Map<string, readonly number[]>();
  const orderFor = (document: Record<string, unknown>, visiting = new Set<string>()): readonly number[] => {
    const id = text(document['id']);
    const cached = orderCache.get(id);
    if (cached) return cached;
    if (!id || visiting.has(id)) return [finiteNumber(document['position']) ?? 0];
    visiting.add(id);
    const parentId = nullableText(document['parentId']);
    const parent = parentId ? byId.get(parentId) : undefined;
    const path = parent ? [...orderFor(parent, visiting)] : [];
    visiting.delete(id);
    const result = [...path, finiteNumber(document['position']) ?? 0];
    orderCache.set(id, result);
    return result;
  };
  const units: StoryNarrativeUnit[] = [];
  let omittedUnsupported = false;
  let omittedAudioCue = false;
  let omittedOverflow = false;
  let omittedLongContent = false;
  let omittedUnanchoredPresence = false;

  for (const document of documents) {
    if (units.length >= maxUnits) {
      omittedOverflow = true;
      break;
    }
    const type = text(document['documentType']).toUpperCase();
    const metadata = object(document['metadata']);
    const manga = object(metadata['manga']);
    const specialized = object(metadata['specializedEditor']);
    if (Object.values(manga).some(isOverLimit) || records(specialized['sequenceItems']).some(item => isOverLimit(item['title']) || isOverLimit(item['detail']))) {
      omittedLongContent = true;
    }
    const links = records(document['participants']);
    const participants: StoryNarrativeUnit['participants'][number][] = links.map(link => ({
        entityId: text(link['entityId']),
        roles: strings(link['roles']).slice(0, 12),
        provenance: 'DOCUMENT_ENTITY_LINK' as const,
      })).filter(link => link.entityId && allowedEntityIds.has(link.entityId));
    if (type === 'PANEL') {
      for (const entityId of strings(manga['characterIds']).filter(id => allowedEntityIds.has(id))) {
        participants.push({ entityId, roles: ['CAST_LINK'], provenance: 'MANGA_CAST_LINK' });
      }
      const placeId = text(manga['placeId']);
      if (placeId && allowedEntityIds.has(placeId)) {
        participants.push({ entityId: placeId, roles: ['PLACE_LINK'], provenance: 'MANGA_CAST_LINK' });
      }
    }
    const events = timelineEvents
      .filter(event => event.documentId === text(document['id']))
      .map(event => ({
        eventId: event.id,
        displayDate: event.displayDate,
        sortValue: event.sortValue,
        narrativeMode: timelineNarrativeMode(event),
      }));
    if (participants.some(link => link.roles.some(role => role.trim().toUpperCase() === 'PRESENT'))
      && (!events.some(event => event.narrativeMode === 'CANONICAL') || !hasChapterAncestor(document, byId))) {
      omittedUnanchoredPresence = true;
    }
    const declaredVoice = nullableText(specialized['pov']) ?? nullableText(document['declaredVoice']);
    const base = {
      projectId: expectedProjectId,
      sourceDocumentId: text(document['id']),
      parentDocumentId: nullableText(document['parentId']),
      presentationOrder: orderFor(document),
      temporalReferences: events,
      participants,
      declaredVoice,
      sourceVersion: finiteNumber(document['version']),
      sourceUpdatedAt: nullableText(document['updatedAt']),
    };
    const documentKind = kindForDocument(type);
    if (!documentKind) {
      if (!['SERIES', 'BOOK', 'PART', 'ARC', 'VOLUME'].includes(type)) omittedUnsupported = true;
      continue;
    }

    const mangaContent = type === 'PANEL' ? mangaPanelContent(manga) : type === 'PAGE' ? mangaPageContent(manga) : [];
    const unitContent = type === 'PANEL'
      ? mangaContent
      : type === 'PAGE'
        ? mangaContent
        : [];
    const formatContext = specializedContextContent(specialized);
    units.push({
      ...base,
      id: `document:${base.sourceDocumentId}`,
      sourceUnitId: null,
      documentType: type,
      kind: documentKind,
      content: [...unitContent, ...formatContext],
      sourceLocations: [...unitContent, ...formatContext].map(part => part.provenance),
    });

    const sequenceItems = records(specialized['sequenceItems']);
    if (document['sequenceTruncated'] === true || sequenceItems.length > maxSequenceItems) omittedOverflow = true;
    if (sequenceItems.length) {
      if (type !== 'SEQUENCE' && type !== 'CHAPTER' && type !== 'SCENE') {
        omittedUnsupported = true;
      } else {
        for (const [index, item] of sequenceItems.slice(0, maxSequenceItems).entries()) {
          if (units.length >= maxUnits) {
            omittedOverflow = true;
            break;
          }
          const itemKind = text(item['kind']).toUpperCase();
          if (['AUDIO_CUE', 'MUSIC', 'SFX', 'PRODUCTION_NOTE'].includes(itemKind)) {
            omittedAudioCue = true;
            continue;
          }
          if (!NARRATIVE_SEQUENCE_KINDS.has(itemKind)) continue;
          const itemId = text(item['id']);
          if (!itemId) continue;
          const detail = boundedText(item['detail']);
          const title = boundedText(item['title']);
          units.push({
            ...base,
            id: `structure:${base.sourceDocumentId}:${itemId}`,
            sourceUnitId: itemId,
            documentType: type,
            kind: itemKind === 'PANEL' ? 'WEBTOON_PANEL' : 'DOCUMENT',
            presentationOrder: [...base.presentationOrder, index],
            content: [
              ...(title ? [{ field: 'title', text: title, provenance: `metadata.specializedEditor.sequenceItems[${index}].title` }] : []),
              ...(detail ? [{ field: 'detail', text: detail, provenance: `metadata.specializedEditor.sequenceItems[${index}].detail` }] : []),
            ],
            sourceLocations: [`metadata.specializedEditor.sequenceItems[${index}]`],
          });
        }
      }
    }
  }

  const totalDocuments = Math.max(0, Math.floor(finiteNumber(payload.totalDocuments) ?? rawDocuments.length));
  const truncated = payload.truncated === true || totalDocuments > documents.length || omittedOverflow;
  const noCompatibleUnits = units.length === 0;
  const limitations = [
    'Esto proyecta estructura explícita, no extrae hechos del texto libre ni habilita reglas deterministas nuevas por sí solo.',
    ...(omittedUnsupported ? ['Uno o más tipos/documentos no exponen una estructura narrativa soportada.'] : []),
    ...(omittedAudioCue ? ['Cues, música, SFX y notas de producción se excluyeron; no se infieren eventos desde audio.'] : []),
    ...(omittedLongContent ? ['Campos narrativos estructurados demasiado largos se omitieron completos; el documento fuente conserva el texto íntegro.'] : []),
    ...(omittedUnanchoredPresence ? ['Algunos enlaces PRESENT no tienen un evento canónico y capítulo de lectura verificables; no se usan para reglas temporales.'] : []),
    ...(noCompatibleUnits ? ['No hay unidades narrativas estructuradas suficientes para declarar cobertura completa.'] : []),
    ...(truncated ? ['La fuente excede el límite seguro de documentos/unidades; la cobertura es parcial.'] : []),
    ...(documents.some(document => text(document['documentType']).toUpperCase() === 'PANEL')
      ? ['Los enlaces de participantes son anotaciones del autor, no presencia física inferida.'] : []),
  ];
  return {
    units,
    coverage: {
      available: true,
      complete: !noCompatibleUnits && !truncated && !omittedUnsupported && !omittedAudioCue && !omittedLongContent && !omittedUnanchoredPresence,
      totalDocuments,
      projectedDocuments: documents.length,
      projectedUnits: units.length,
      truncated,
      limitations,
    },
  };
}

/** Adds only explicit physical-presence links anchored to an existing canonical event. */
export function addCanonicalNarrativePresence(
  context: ContinuityContext,
  units: readonly StoryNarrativeUnit[],
  events: readonly TimelineEvent[],
  projectId: string,
): ContinuityContext {
  if (!units.length || !context.documents.length || !context.entities.length) return context;

  const chapterIds = new Set(context.documents.map(document => document.id));
  const entityIds = new Set(context.entities.map(entity => entity.id));
  const eventById = new Map(events
    .filter(event => event.projectId === projectId)
    .map(event => [event.id, event] as const));
  const documentUnitById = new Map<string, StoryNarrativeUnit>();
  for (const unit of units) {
    if (unit.projectId === projectId && unit.sourceUnitId === null && !documentUnitById.has(unit.sourceDocumentId)) {
      documentUnitById.set(unit.sourceDocumentId, unit);
    }
  }

  const additions = new Map<string, { documentId: string; entityId: string }>();
  for (const unit of units) {
    if (unit.projectId !== projectId || unit.sourceUnitId !== null) continue;
    const canonicalEvent = unit.temporalReferences.some(reference => {
      const event = eventById.get(reference.eventId);
      return event?.documentId === unit.sourceDocumentId
        && timelineNarrativeMode(event) === 'CANONICAL';
    });
    if (!canonicalEvent) continue;

    const documentId = chapterAncestorId(unit, documentUnitById, chapterIds);
    if (!documentId) continue;
    for (const participant of unit.participants) {
      if (participant.provenance !== 'DOCUMENT_ENTITY_LINK'
        || !entityIds.has(participant.entityId)
        || !participant.roles.some(role => role.trim().toUpperCase() === 'PRESENT')) continue;
      additions.set(`${documentId}:${participant.entityId}`, { documentId, entityId: participant.entityId });
    }
  }
  if (!additions.size) return context;

  const mentions = new Map(context.mentions.map(mention => [
    `${mention.documentId}:${mention.entityId}`,
    { ...mention, roles: [...new Set(mention.roles ?? [])] },
  ]));
  for (const [key, mention] of additions) {
    const existing = mentions.get(key);
    mentions.set(key, {
      documentId: mention.documentId,
      entityId: mention.entityId,
      roles: [...new Set([...(existing?.roles ?? []), 'PRESENT'])].sort(),
      ...(existing?.excerpts ? { excerpts: existing.excerpts } : {}),
    });
  }
  return { ...context, mentions: [...mentions.values()] };
}

function hasChapterAncestor(
  document: Record<string, unknown>,
  documents: ReadonlyMap<string, Record<string, unknown>>,
): boolean {
  let current: Record<string, unknown> | undefined = document;
  const visited = new Set<string>();
  for (let depth = 0; current && depth < 32; depth++) {
    const id = text(current['id']);
    if (!id || visited.has(id)) return false;
    if (text(current['documentType']).toUpperCase() === 'CHAPTER') return true;
    visited.add(id);
    const parentId = nullableText(current['parentId']);
    current = parentId ? documents.get(parentId) : undefined;
  }
  return false;
}

function chapterAncestorId(
  unit: StoryNarrativeUnit,
  documents: ReadonlyMap<string, StoryNarrativeUnit>,
  chapterIds: ReadonlySet<string>,
): string | null {
  let current: StoryNarrativeUnit | undefined = unit;
  const visited = new Set<string>();
  for (let depth = 0; current && depth < 32; depth++) {
    const id = current.sourceDocumentId;
    if (!id || visited.has(id)) return null;
    if (chapterIds.has(id)) return id;
    visited.add(id);
    current = current.parentDocumentId ? documents.get(current.parentDocumentId) : undefined;
  }
  return null;
}

function mangaPanelContent(manga: Record<string, unknown>): StoryNarrativeUnit['content'] {
  const fields = ['visualDescription', 'action', 'dialogue', 'thought', 'narration'] as const;
  return fields.flatMap(field => {
    const textValue = boundedText(manga[field]);
    return textValue ? [{ field, text: textValue, provenance: `metadata.manga.${field}` }] : [];
  });
}

function mangaPageContent(manga: Record<string, unknown>): StoryNarrativeUnit['content'] {
  const layout = boundedText(manga['layout']);
  const pacing = boundedText(manga['pacing']);
  return [
    ...(layout ? [{ field: 'layout', text: layout, provenance: 'metadata.manga.layout' }] : []),
    ...(pacing ? [{ field: 'pacing', text: pacing, provenance: 'metadata.manga.pacing' }] : []),
  ];
}

function specializedContextContent(specialized: Record<string, unknown>): StoryNarrativeUnit['content'] {
  const fields = ['act', 'location', 'moment', 'dateContext'] as const;
  return fields.flatMap(field => {
    const value = boundedText(specialized[field]);
    return value ? [{ field, text: value, provenance: `metadata.specializedEditor.${field}` }] : [];
  });
}

function kindForDocument(type: string): StoryNarrativeUnitKind | null {
  switch (type) {
    case 'CHAPTER': return 'CHAPTER';
    case 'SCENE': return 'SCENE';
    case 'PAGE': return 'PAGE';
    case 'PANEL': return 'PANEL';
    case 'ACT': return 'ACT';
    case 'SEQUENCE': return 'SEQUENCE';
    default: return null;
  }
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && !!item.trim()) : [];
}
function object(value: unknown): Record<string, unknown> { return isRecord(value) ? value : {}; }
function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function text(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function nullableText(value: unknown): string | null { return text(value) || null; }
function finiteNumber(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
function boundedText(value: unknown): string { const normalized = text(value); return normalized.length <= MAX_TEXT_LENGTH ? normalized : ''; }
function isOverLimit(value: unknown): boolean { return typeof value === 'string' && value.trim().length > MAX_TEXT_LENGTH; }
