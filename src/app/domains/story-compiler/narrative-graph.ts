import { isNonPhysicalNarrativeMode, StoryNarrativeMode } from '../continuity/continuity.models';
import { StoryBeat } from '../plot/plot.models';
import { timelineNarrativeMode } from '../timeline/timeline.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import { buildStoryIntelligenceGraph } from './story-intelligence';
import { buildStoryKnowledgeGraph } from './story-knowledge';

export type CharacterJourneyKind =
  | 'MENTION'
  | 'PHYSICAL_PRESENCE'
  | 'EVENT_PARTICIPATION'
  | 'STATE_CHANGE'
  | 'RELATIONSHIP_CHANGE'
  | 'KNOWLEDGE_ACQUIRED';

export type NarrativeGraphCoverage = 'ANALYSED' | 'PARTIAL' | 'NOT_ANALYSED';

export interface CharacterJourneyEntry {
  readonly id: string;
  readonly kind: CharacterJourneyKind;
  readonly label: string;
  readonly detail: string;
  readonly documentId: string | null;
  readonly eventId: string | null;
  readonly presentationOrder: number | null;
  readonly storyOrder: number | null;
  readonly narrativeMode: string | null;
  /** Every row in this projection comes from an author-linked structured record. */
  readonly evidence: 'EXPLICIT';
}

export interface CharacterJourneyProjection {
  readonly entries: readonly CharacterJourneyEntry[];
  readonly coverage: NarrativeGraphCoverage;
  readonly limitations: readonly string[];
}

export interface CausalJourneyRow {
  readonly id: string;
  readonly relation: string;
  readonly sourceBeatId: string;
  readonly sourceLabel: string;
  readonly sourceDocumentId: string | null;
  readonly sourceEventId: string | null;
  readonly targetBeatId: string;
  readonly targetLabel: string;
  readonly targetDocumentId: string | null;
  readonly targetEventId: string | null;
  readonly presentationOrder: 'BEFORE' | 'AFTER' | 'SAME' | 'UNKNOWN';
  readonly chronologicalOrder: 'BEFORE' | 'AFTER' | 'SIMULTANEOUS' | 'UNKNOWN';
}

export interface CausalJourneyProjection {
  readonly rows: readonly CausalJourneyRow[];
  readonly hasCycle: boolean;
  readonly coverage: NarrativeGraphCoverage;
  readonly limitations: readonly string[];
}

const PHYSICAL_PARTICIPATION_ROLES = new Set([
  'PARTICIPANT', 'WITNESS', 'RESPONSIBLE', 'USES_POWER', 'PRESENT',
]);

interface NarrativeGraphQueryIndex {
  readonly documents: ReadonlyMap<string, StoryCompilerSnapshot['continuity']['documents'][number]>;
  readonly events: ReturnType<typeof eventIndex>;
  readonly mentionsByEntity: ReadonlyMap<string, StoryCompilerSnapshot['continuity']['mentions']>;
  readonly participationsByEntity: ReadonlyMap<string, StoryCompilerSnapshot['timelineParticipations']>;
  readonly statesByEntity: ReadonlyMap<string, StoryCompilerSnapshot['timelineStates']>;
  readonly knowledge: ReturnType<typeof buildStoryKnowledgeGraph>;
  readonly knowledgeByCharacter: ReadonlyMap<string, ReturnType<typeof buildStoryKnowledgeGraph>['assertions']>;
  readonly intelligence: ReturnType<typeof buildStoryIntelligenceGraph>;
}

const NARRATIVE_GRAPH_INDEX = new WeakMap<StoryCompilerSnapshot, NarrativeGraphQueryIndex>();

/**
 * Projects a character journey exclusively from persisted links, events,
 * states and knowledge assertions. Text proximity never creates presence,
 * travel, conversations or knowledge.
 */
export function buildCharacterJourney(
  snapshot: StoryCompilerSnapshot,
  characterId: string,
  limit = 120,
): CharacterJourneyProjection {
  const index = narrativeGraphIndex(snapshot);
  const documents = index.documents;
  const events = index.events;
  const rows: CharacterJourneyEntry[] = [];
  const add = (entry: Omit<CharacterJourneyEntry, 'presentationOrder' | 'storyOrder' | 'narrativeMode' | 'evidence'>): void => {
    const event = entry.eventId ? events.get(entry.eventId) : null;
    const documentId = entry.documentId ?? event?.documentId ?? null;
    rows.push({
      ...entry,
      documentId,
      presentationOrder: documentId ? documents.get(documentId)?.order ?? null : null,
      storyOrder: event?.sortValue ?? null,
      narrativeMode: event?.narrativeMode ?? null,
      evidence: 'EXPLICIT',
    });
  };

  for (const mention of index.mentionsByEntity.get(characterId) ?? []) {
    add({
      id: `mention:${mention.documentId}:${characterId}`,
      kind: 'MENTION',
      label: documents.get(mention.documentId)?.title ?? 'Documento',
      detail: mention.roles?.length ? `Enlace: ${mention.roles.join(', ')}` : 'Mención enlazada',
      documentId: mention.documentId,
      eventId: null,
    });
    if (mention.roles?.some(role => role.trim().toUpperCase() === 'PRESENT')) {
      const canonicalEvents = [...events.values()].filter(event =>
        event.documentId === mention.documentId && event.narrativeMode === 'CANONICAL');
      const canonicalEvent = canonicalEvents.length === 1 ? canonicalEvents[0]! : null;
      add({
        id: `presence:${mention.documentId}:${characterId}`,
        kind: 'PHYSICAL_PRESENCE',
        label: canonicalEvent?.title ?? documents.get(mention.documentId)?.title ?? 'Documento',
        detail: canonicalEvent
          ? 'Presencia física declarada y anclada a un evento canónico'
          : 'Presencia declarada sin un único instante narrativo inequívoco',
        documentId: mention.documentId,
        eventId: canonicalEvent?.id ?? null,
      });
    }
  }

  for (const participation of index.participationsByEntity.get(characterId) ?? []) {
    const event = events.get(participation.eventId);
    add({
      id: `participation:${participation.eventId}:${characterId}:${participation.role}`,
      kind: 'EVENT_PARTICIPATION',
      label: event?.title ?? 'Evento',
      detail: `Participación explícita: ${participation.role || 'sin rol'}`,
      documentId: event?.documentId ?? null,
      eventId: participation.eventId,
    });
    const role = participation.role.trim().toUpperCase();
    if (PHYSICAL_PARTICIPATION_ROLES.has(role)
      && event && !isNonPhysicalNarrativeMode(event.narrativeMode)) {
      add({
        id: `physical:${participation.eventId}:${characterId}:${role}`,
        kind: 'PHYSICAL_PRESENCE',
        label: event.title,
        detail: `Presencia física respaldada por el rol ${participation.role}`,
        documentId: event.documentId,
        eventId: participation.eventId,
      });
    }
  }

  for (const state of index.statesByEntity.get(characterId) ?? []) {
    const subject = state.subjectEntityId === characterId;
    const related = state.propertyKey === 'RELATIONSHIP' && state.valueEntityId === characterId;
    if (!subject && !related) continue;
    if (state.propertyKey === 'KNOWLEDGE' && snapshot.coverage.knowledge) continue;
    const kind: CharacterJourneyKind = state.propertyKey === 'RELATIONSHIP'
      ? 'RELATIONSHIP_CHANGE'
      : state.propertyKey === 'KNOWLEDGE'
        ? 'KNOWLEDGE_ACQUIRED'
        : 'STATE_CHANGE';
    add({
      id: `state:${state.id}`,
      kind,
      label: state.propertyKey,
      detail: related
        ? `Relación registrada con ${state.subjectName}`
        : state.valueEntityName ?? state.notes ?? displayValue(state.valueData),
      documentId: null,
      eventId: state.startsAtEventId,
    });
  }

  if (snapshot.coverage.knowledge) {
    const facts = new Map(index.knowledge.facts.map(fact => [fact.id, fact.label]));
    for (const assertion of index.knowledgeByCharacter.get(characterId) ?? []) {
      if (!assertion.startsAtEventId) continue;
      if (assertion.status === 'DOES_NOT_KNOW' || assertion.status === 'LIES_ABOUT') continue;
      add({
        id: `knowledge:${assertion.id}`,
        kind: 'KNOWLEDGE_ACQUIRED',
        label: facts.get(assertion.factId) ?? 'Hecho narrativo',
        detail: `${assertion.status} · fuente estructurada`,
        documentId: null,
        eventId: assertion.startsAtEventId,
      });
    }
  }

  const entries = dedupe(rows)
    .sort(compareJourney)
    .slice(0, Math.max(1, limit));
  const coverage = !snapshot.coverage.continuity
    ? 'NOT_ANALYSED'
    : snapshot.coverage.timeline && snapshot.coverage.knowledge
      ? 'ANALYSED'
      : 'PARTIAL';
  return {
    entries,
    coverage,
    limitations: [
      ...(snapshot.coverage.timeline ? [] : ['Cronología o participaciones no disponibles.']),
      ...(snapshot.coverage.knowledge ? [] : ['Conocimiento narrativo no disponible.']),
      ...(rows.length > entries.length ? [`Se muestran ${entries.length} de ${rows.length} registros explícitos.`] : []),
      'La ausencia de registros no demuestra que el personaje no estuviera presente.',
    ],
  };
}

/** Explicit cause/effect only. Presentation, chronology and causality stay separate. */
export function buildCausalJourney(
  snapshot: StoryCompilerSnapshot,
  point: { readonly eventId: string | null; readonly documentId: string | null },
  limit = 40,
): CausalJourneyProjection {
  if (!snapshot.coverage.causal || !snapshot.coverage.plot) {
    return {
      rows: [], hasCycle: false, coverage: 'NOT_ANALYSED',
      limitations: ['Las relaciones causales estructuradas no están disponibles.'],
    };
  }
  const index = narrativeGraphIndex(snapshot);
  const graph = index.intelligence;
  const beatById = new Map(graph.beats.map(beat => [beat.id, beat]));
  const relevant = new Set(graph.beats
    .filter(beat => beat.timelineEventId === point.eventId
      || (!point.eventId && point.documentId !== null && beat.documentId === point.documentId))
    .map(beat => beat.id));
  const rows = graph.causalEdges
    .filter(edge => relevant.has(edge.sourceBeatId) || relevant.has(edge.targetBeatId))
    .flatMap(edge => {
      const source = beatById.get(edge.sourceBeatId);
      const target = beatById.get(edge.targetBeatId);
      return source && target ? [causalRow(source, target, edge.relation, index.events, index.documents)] : [];
    })
    .slice(0, Math.max(1, limit));
  return {
    rows,
    hasCycle: containsCausalCycle(graph.causalEdges),
    coverage: snapshot.coverage.causal && snapshot.coverage.plot ? 'ANALYSED' : 'PARTIAL',
    limitations: [
      ...(graph.causalEdges.length > rows.length && rows.length >= limit
        ? [`Se muestran como máximo ${limit} relaciones causales vinculadas.`]
        : []),
      'Solo se muestran relaciones causales declaradas; la cercanía en el manuscrito no implica causalidad.',
    ],
  };
}

function causalRow(
  source: StoryBeat,
  target: StoryBeat,
  relation: string,
  eventById: ReturnType<typeof eventIndex>,
  documents: ReadonlyMap<string, StoryCompilerSnapshot['continuity']['documents'][number]>,
): CausalJourneyRow {
  const sourceDocumentId = source.documentId ?? (source.timelineEventId ? eventById.get(source.timelineEventId)?.documentId ?? null : null);
  const targetDocumentId = target.documentId ?? (target.timelineEventId ? eventById.get(target.timelineEventId)?.documentId ?? null : null);
  const sourcePresentation = sourceDocumentId ? documents.get(sourceDocumentId)?.order : undefined;
  const targetPresentation = targetDocumentId ? documents.get(targetDocumentId)?.order : undefined;
  const sourceStory = source.timelineEventId ? eventById.get(source.timelineEventId)?.sortValue ?? null : null;
  const targetStory = target.timelineEventId ? eventById.get(target.timelineEventId)?.sortValue ?? null : null;
  return {
    id: `${source.id}:${target.id}:${relation}`,
    relation,
    sourceBeatId: source.id,
    sourceLabel: source.description || source.beatType,
    sourceDocumentId,
    sourceEventId: source.timelineEventId,
    targetBeatId: target.id,
    targetLabel: target.description || target.beatType,
    targetDocumentId,
    targetEventId: target.timelineEventId,
    presentationOrder: compareNumbers(sourcePresentation, targetPresentation, 'SAME'),
    chronologicalOrder: compareNumbers(sourceStory, targetStory, 'SIMULTANEOUS'),
  };
}

function narrativeGraphIndex(snapshot: StoryCompilerSnapshot): NarrativeGraphQueryIndex {
  const cached = NARRATIVE_GRAPH_INDEX.get(snapshot);
  if (cached) return cached;
  const mentionsByEntity = new Map<string, StoryCompilerSnapshot['continuity']['mentions'][number][]>();
  const participationsByEntity = new Map<string, StoryCompilerSnapshot['timelineParticipations'][number][]>();
  const statesByEntity = new Map<string, StoryCompilerSnapshot['timelineStates'][number][]>();
  for (const mention of snapshot.continuity.mentions) append(mentionsByEntity, mention.entityId, mention);
  for (const participation of snapshot.timelineParticipations)
    append(participationsByEntity, participation.entityId, participation);
  for (const state of snapshot.timelineStates) {
    append(statesByEntity, state.subjectEntityId, state);
    if (state.propertyKey === 'RELATIONSHIP' && state.valueEntityId && state.valueEntityId !== state.subjectEntityId)
      append(statesByEntity, state.valueEntityId, state);
  }
  const knowledge = buildStoryKnowledgeGraph(snapshot);
  const knowledgeByCharacter = new Map<string, ReturnType<typeof buildStoryKnowledgeGraph>['assertions'][number][]>();
  for (const assertion of knowledge.assertions)
    append(knowledgeByCharacter, assertion.characterId, assertion);
  const built: NarrativeGraphQueryIndex = {
    documents: new Map(snapshot.continuity.documents.map(document => [document.id, document])),
    events: eventIndex(snapshot),
    mentionsByEntity,
    participationsByEntity,
    statesByEntity,
    knowledge,
    knowledgeByCharacter,
    intelligence: buildStoryIntelligenceGraph(snapshot),
  };
  NARRATIVE_GRAPH_INDEX.set(snapshot, built);
  return built;
}

function append<T>(index: Map<string, T[]>, key: string, value: T): void {
  const values = index.get(key);
  if (values) values.push(value);
  else index.set(key, [value]);
}

function compareNumbers<TSame extends 'SAME' | 'SIMULTANEOUS'>(
  left: number | null | undefined,
  right: number | null | undefined,
  same: TSame,
): 'BEFORE' | 'AFTER' | TSame | 'UNKNOWN' {
  if (left === null || left === undefined || right === null || right === undefined) return 'UNKNOWN';
  return left < right ? 'BEFORE' : left > right ? 'AFTER' : same;
}

function containsCausalCycle(edges: readonly { sourceBeatId: string; targetBeatId: string }[]): boolean {
  const outgoing = new Map<string, string[]>();
  for (const edge of edges) outgoing.set(edge.sourceBeatId, [...(outgoing.get(edge.sourceBeatId) ?? []), edge.targetBeatId]);
  const visited = new Set<string>();
  const active = new Set<string>();
  const walk = (id: string): boolean => {
    if (active.has(id)) return true;
    if (visited.has(id)) return false;
    visited.add(id); active.add(id);
    for (const next of outgoing.get(id) ?? []) if (walk(next)) return true;
    active.delete(id);
    return false;
  };
  return [...outgoing.keys()].some(walk);
}

function eventIndex(snapshot: StoryCompilerSnapshot): Map<string, {
  id: string; title: string; documentId: string | null; sortValue: number | null; narrativeMode: StoryNarrativeMode;
}> {
  const events = new Map<string, { id: string; title: string; documentId: string | null; sortValue: number | null; narrativeMode: StoryNarrativeMode }>();
  for (const event of snapshot.continuity.events) {
    events.set(event.id, {
      id: event.id, title: event.title, documentId: event.documentId,
      sortValue: event.sortValue, narrativeMode: event.narrativeMode ?? 'CANONICAL',
    });
  }
  for (const event of snapshot.timelineEvents) {
    events.set(event.id, {
      id: event.id, title: event.title, documentId: event.documentId,
      sortValue: event.sortValue, narrativeMode: timelineNarrativeMode(event),
    });
  }
  return events;
}

function compareJourney(left: CharacterJourneyEntry, right: CharacterJourneyEntry): number {
  const presentation = (left.presentationOrder ?? Number.MAX_SAFE_INTEGER)
    - (right.presentationOrder ?? Number.MAX_SAFE_INTEGER);
  if (presentation) return presentation;
  const story = (left.storyOrder ?? Number.MAX_SAFE_INTEGER) - (right.storyOrder ?? Number.MAX_SAFE_INTEGER);
  return story || left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id);
}

function dedupe(rows: readonly CharacterJourneyEntry[]): CharacterJourneyEntry[] {
  return [...new Map(rows.map(row => [row.id, row])).values()];
}

function displayValue(value: Readonly<Record<string, unknown>> | null): string {
  if (!value) return 'Cambio registrado';
  for (const key of ['label', 'value', 'status', 'name', 'description']) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate.trim()) return candidate;
  }
  return 'Cambio estructurado registrado';
}
