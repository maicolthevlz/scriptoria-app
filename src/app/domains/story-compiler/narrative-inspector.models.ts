import { scopeKnowledgeForScene } from '../assistant/knowledge-boundaries';
import { resolveCurrentSceneEvent } from '../assistant/narrative-context.models';
import { TimelineEvent } from '../timeline/timeline.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import { StoryFinding } from './story-compiler.models';
import { buildStoryIntelligenceGraph } from './story-intelligence';
import { buildStoryKnowledgeGraph } from './story-knowledge';
import { buildStoryWorldStateCheckpoints } from './story-world-state';
import {
  CausalJourneyProjection,
  CharacterJourneyProjection,
  buildCausalJourney,
  buildCharacterJourney,
} from './narrative-graph';

export interface InspectorKnowledgeRow {
  readonly factId: string;
  readonly label: string;
  readonly status: string;
  readonly sourceEventId: string | null;
}

export interface InspectorStateRow {
  readonly id: string;
  readonly property: string;
  readonly value: string;
  readonly notes: string | null;
  readonly sourceEventId: string | null;
}

export interface InspectorThreadRow {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly beats: readonly { id: string; title: string; type: string; documentId: string | null; eventId: string | null }[];
  readonly setups: readonly { beatId: string; status: string; payoffBeatId: string | null; payoffDocumentId: string | null; payoffEventId: string | null }[];
  readonly promises: readonly { beatId: string; status: string; deadlineEventId: string | null; fulfilledByBeatId: string | null; fulfilledDocumentId: string | null; fulfilledEventId: string | null }[];
}

export interface InspectorFindingRow {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly severity: string;
  readonly documentId: string | null;
  readonly eventId: string | null;
}

export function inspectorCharacterJourney(
  snapshot: StoryCompilerSnapshot,
  characterId: string,
): CharacterJourneyProjection {
  return buildCharacterJourney(snapshot, characterId, 80);
}

export function inspectorCausalJourney(
  snapshot: StoryCompilerSnapshot,
  eventId: string | null,
  documentId: string | null,
): CausalJourneyProjection {
  return buildCausalJourney(snapshot, { eventId, documentId }, 24);
}

export function inspectorFindingRows(
  findings: readonly StoryFinding[], characterId: string, eventId: string | null,
): InspectorFindingRow[] {
  if (!eventId) return [];
  return findings.filter(finding => finding.status === 'ACTIVE'
      && finding.entities.includes(characterId)
      && finding.sourceLocations.some(location => location.eventId === eventId))
    .map(finding => {
      const source = finding.sourceLocations.find(location => location.eventId === eventId)!;
      return { id: finding.id, title: finding.title, message: finding.message, severity: finding.severity, documentId: source.documentId, eventId };
    })
    .slice(0, 20);
}

export function inspectorInitialEvent(
  events: readonly TimelineEvent[], documentId: string | null, linkedEventId: string | null, allowDocumentFallback = true,
): TimelineEvent | null {
  if (!documentId) return null;
  const explicitlyLinked = linkedEventId ? events.find(event => event.id === linkedEventId && event.documentId === documentId) : null;
  if (explicitlyLinked) return explicitlyLinked;
  return allowDocumentFallback ? resolveCurrentSceneEvent(events, documentId, null) : null;
}

export function inspectorKnowledgeRows(
  snapshot: StoryCompilerSnapshot, characterId: string, eventId: string | null,
): InspectorKnowledgeRow[] {
  const graph = buildStoryKnowledgeGraph(snapshot);
  const scoped = scopeKnowledgeForScene(graph, snapshot.timelineEvents, eventId, characterId);
  const labels = new Map(scoped.facts.map(fact => [fact.id, fact.label]));
  return scoped.assertions
    .map(assertion => ({
      factId: assertion.factId,
      label: labels.get(assertion.factId) ?? 'Afirmación narrativa',
      status: assertion.status,
      sourceEventId: assertion.sourceEventId,
    }))
    .slice(0, 40);
}

export function inspectorStateRows(
  snapshot: StoryCompilerSnapshot, characterId: string, eventId: string | null,
): InspectorStateRow[] {
  if (!eventId) return [];
  const checkpoint = buildStoryWorldStateCheckpoints(snapshot.timelineEvents, snapshot.timelineStates)
    .find(item => item.eventId === eventId);
  if (!checkpoint) return [];
  const activeIds = new Set(Object.values(checkpoint.activeStateIds[characterId] ?? {}).flat());
  return snapshot.timelineStates
    .filter(state => state.subjectEntityId === characterId && state.propertyKey !== 'KNOWLEDGE' && activeIds.has(state.id))
    .map(state => ({
      id: state.id,
      property: state.propertyKey,
      value: state.valueEntityName ?? displayStateValue(state.valueData),
      notes: state.notes,
      sourceEventId: state.startsAtEventId,
    }));
}

export function inspectorThreadRows(
  snapshot: StoryCompilerSnapshot, eventId: string | null, documentId: string | null,
): InspectorThreadRow[] {
  if (!eventId) return [];
  const graph = buildStoryIntelligenceGraph(snapshot);
  const beats = graph.beats.filter(beat =>
    beat.timelineEventId === eventId
    || (beat.timelineEventId === null && documentId !== null && beat.documentId === documentId),
  );
  const relevantThreadIds = new Set(beats.map(beat => beat.storyThreadId));
  const setups = new Map(graph.setups.map(item => [item.beatId, item]));
  const promises = new Map(graph.promises.map(item => [item.beatId, item]));
  const beatById = new Map(graph.beats.map(beat => [beat.id, beat]));
  return graph.threads.filter(thread => relevantThreadIds.has(thread.id)).map(thread => {
    const threadBeats = beats.filter(beat => beat.storyThreadId === thread.id);
    return {
      id: thread.id,
      title: thread.title,
      status: thread.status,
      beats: threadBeats.map(beat => ({ id: beat.id, title: beat.description, type: beat.beatType, documentId: beat.documentId, eventId: beat.timelineEventId })),
      setups: threadBeats.flatMap(beat => {
        const setup = setups.get(beat.id);
        const payoff = setup?.payoffBeatId ? beatById.get(setup.payoffBeatId) : null;
        return setup ? [{ beatId: setup.beatId, status: setup.status, payoffBeatId: setup.payoffBeatId, payoffDocumentId: payoff?.documentId ?? null, payoffEventId: payoff?.timelineEventId ?? null }] : [];
      }),
      promises: threadBeats.flatMap(beat => {
        const promise = promises.get(beat.id);
        const fulfillment = promise?.fulfilledByBeatId ? beatById.get(promise.fulfilledByBeatId) : null;
        return promise ? [{ beatId: promise.beatId, status: promise.status, deadlineEventId: promise.deadlineEventId, fulfilledByBeatId: promise.fulfilledByBeatId, fulfilledDocumentId: fulfillment?.documentId ?? null, fulfilledEventId: fulfillment?.timelineEventId ?? null }] : [];
      }),
    };
  });
}

export function inspectorSourceRoute(
  projectId: string, eventId: string | null, documentId: string | null, events: readonly TimelineEvent[],
): string[] | null {
  const eventDocumentId = documentId ?? (eventId ? events.find(event => event.id === eventId)?.documentId : null);
  return eventDocumentId ? ['/projects', projectId, 'documents', eventDocumentId, 'write'] : null;
}

function displayStateValue(value: Readonly<Record<string, unknown>> | null): string {
  if (!value) return 'Valor registrado';
  const preferred = ['label', 'value', 'status', 'name', 'description']
    .map(key => value[key]).find(candidate => typeof candidate === 'string' && candidate.trim());
  if (typeof preferred === 'string') return preferred;
  try { return JSON.stringify(value); } catch { return 'Valor registrado'; }
}
