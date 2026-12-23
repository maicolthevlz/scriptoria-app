import { describe, expect, it } from 'vitest';

import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import { buildCausalJourney, buildCharacterJourney } from './narrative-graph';

const now = new Date('2026-01-01T00:00:00.000Z');

function snapshot(overrides: Partial<StoryCompilerSnapshot> = {}): StoryCompilerSnapshot {
  return {
    continuity: {
      documents: [
        { id: 'chapter-1', title: 'Primero al leer', order: 0, wordCount: 100 },
        { id: 'chapter-2', title: 'Después al leer', order: 1, wordCount: 100 },
      ],
      entities: [
        { id: 'hero', name: 'Mara', typeKey: 'CHARACTER', enumeratedFields: [] },
        { id: 'ally', name: 'Ivo', typeKey: 'CHARACTER', enumeratedFields: [] },
      ],
      mentions: [{ documentId: 'chapter-1', entityId: 'hero', roles: ['MENTIONED'] }],
      events: [], threads: [],
    },
    timelineEvents: [
      event('effect-event', 2, 'chapter-1'),
      event('cause-event', 1, 'chapter-2', { narrativeMode: 'FLASHBACK' }),
      event('simultaneous-event', 2, 'chapter-2'),
    ],
    timelineStates: [], timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [],
    coverage: { continuity: true, timeline: true, knowledge: true, causal: true, plot: true, promises: true },
    sourceWarning: null, plotThreads: [], plotBeats: [], canonContracts: [], narrativeUnits: [],
    ...overrides,
  };
}

function event(id: string, sortValue: number | null, documentId: string | null, metadata: Record<string, unknown> = {}) {
  return {
    id, projectId: 'project', title: id, description: null, displayDate: null, sortValue,
    durationValue: null, durationUnit: null, importance: 'NORMAL' as const,
    locationEntityId: null, documentId, metadata, createdAt: now, updatedAt: now,
  };
}

function state(id: string, propertyKey: 'LOCATION' | 'RELATIONSHIP' | 'KNOWLEDGE', eventId: string, valueEntityId: string | null = null) {
  return {
    id, projectId: 'project', subjectEntityId: 'hero', subjectName: 'Mara', propertyKey,
    valueEntityId, valueEntityName: valueEntityId === 'ally' ? 'Ivo' : null,
    valueData: propertyKey === 'KNOWLEDGE'
      ? { fact: 'El secreto', factId: id, epistemicStatus: 'KNOWS', sourceEventId: eventId }
      : { value: id },
    startsAtEventId: eventId, endsAtEventId: null,
    notes: null, createdAt: now, updatedAt: now,
  };
}

describe('P2.3 narrative graph projections', () => {
  it('keeps a manuscript mention distinct from physical presence', () => {
    const journey = buildCharacterJourney(snapshot(), 'hero');
    expect(journey.entries.some(row => row.kind === 'MENTION')).toBe(true);
    expect(journey.entries.some(row => row.kind === 'PHYSICAL_PRESENCE')).toBe(false);
  });

  it('recognises explicit participation as presence but never turns a memory into physical presence', () => {
    const model = snapshot({
      timelineEvents: [
        event('present', 1, 'chapter-1'),
        event('memory', 2, 'chapter-2', { narrativeMode: 'MEMORY' }),
      ],
      timelineParticipations: [
        { eventId: 'present', entityId: 'hero', entityName: 'Mara', entityType: 'CHARACTER', role: 'PARTICIPANT', metadata: {} },
        { eventId: 'memory', entityId: 'hero', entityName: 'Mara', entityType: 'CHARACTER', role: 'PARTICIPANT', metadata: {} },
      ],
    });
    const entries = buildCharacterJourney(model, 'hero').entries;
    expect(entries.filter(row => row.kind === 'PHYSICAL_PRESENCE').map(row => row.eventId)).toEqual(['present']);
    expect(entries.filter(row => row.kind === 'EVENT_PARTICIPATION').map(row => row.eventId)).toEqual(['present', 'memory']);
  });

  it('projects state, relationship and knowledge changes, including the related character', () => {
    const model = snapshot({ timelineStates: [
      state('tower', 'LOCATION', 'cause-event'),
      state('alliance', 'RELATIONSHIP', 'effect-event', 'ally'),
      state('secret', 'KNOWLEDGE', 'effect-event'),
    ] });
    const heroKinds = buildCharacterJourney(model, 'hero').entries.map(row => row.kind);
    expect(heroKinds).toEqual(expect.arrayContaining(['STATE_CHANGE', 'RELATIONSHIP_CHANGE', 'KNOWLEDGE_ACQUIRED']));
    expect(buildCharacterJourney(model, 'ally').entries).toContainEqual(expect.objectContaining({
      kind: 'RELATIONSHIP_CHANGE', detail: 'Relación registrada con Mara',
    }));
  });

  it('keeps reading, chronological and causal order separate for a flashback', () => {
    const model = snapshot({
      plotThreads: [{ id: 'thread', projectId: 'project', title: 'Thread', threadType: 'MAIN_PLOT', description: null, status: 'ACTIVE', colorToken: null, position: 0, metadata: {}, createdAt: now, updatedAt: now }],
      plotBeats: [
        beat('cause', 'chapter-2', 'cause-event', null),
        beat('effect', 'chapter-1', 'effect-event', 'cause'),
      ],
    });
    const row = buildCausalJourney(model, { eventId: 'cause-event', documentId: 'chapter-2' }).rows[0];
    expect(row).toMatchObject({ presentationOrder: 'AFTER', chronologicalOrder: 'BEFORE', sourceBeatId: 'cause', targetBeatId: 'effect' });
  });

  it('preserves simultaneous events and reports explicit causal cycles without recursing forever', () => {
    const model = snapshot({
      plotThreads: [{ id: 'thread', projectId: 'project', title: 'Thread', threadType: 'MAIN_PLOT', description: null, status: 'ACTIVE', colorToken: null, position: 0, metadata: {}, createdAt: now, updatedAt: now }],
      plotBeats: [
        beat('a', 'chapter-1', 'effect-event', 'b'),
        beat('b', 'chapter-2', 'simultaneous-event', 'a'),
      ],
    });
    const result = buildCausalJourney(model, { eventId: 'effect-event', documentId: 'chapter-1' });
    expect(result.hasCycle).toBe(true);
    expect(result.rows.some(row => row.chronologicalOrder === 'SIMULTANEOUS')).toBe(true);
  });

  it('returns an honest empty journey for an isolated entity and bounds large projections', () => {
    expect(buildCharacterJourney(snapshot(), 'isolated').entries).toEqual([]);
    const mentions = Array.from({ length: 2_000 }, (_, index) => ({
      documentId: index % 2 ? 'chapter-1' : 'chapter-2', entityId: 'hero', roles: ['MENTIONED'],
    }));
    const result = buildCharacterJourney(snapshot({ continuity: { ...snapshot().continuity, mentions } }), 'hero', 25);
    expect(result.entries.length).toBeLessThanOrEqual(25);
    expect(result.limitations.some(item => item.includes('Se muestran'))).toBe(true);
  });
});

function beat(id: string, documentId: string, timelineEventId: string, causedByBeatId: string | null) {
  return {
    id, projectId: 'project', storyThreadId: 'thread', documentId, timelineEventId,
    causedByBeatId, causalRelation: 'CAUSES' as const, beatType: 'CAUSE' as const,
    description: id, position: 0, metadata: {}, createdAt: now, updatedAt: now,
  };
}
