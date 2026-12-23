import { describe, expect, it } from 'vitest';
import { TimelineEvent } from '../timeline/timeline.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import { StoryFinding } from './story-compiler.models';
import {
  inspectorInitialEvent,
  inspectorFindingRows,
  inspectorKnowledgeRows,
  inspectorSourceRoute,
  inspectorStateRows,
  inspectorThreadRows,
} from './narrative-inspector.models';

const date = new Date('2025-01-01T00:00:00Z');
const event = (id: string, sortValue: number | null, documentId: string | null = 'chapter-1'): TimelineEvent => ({
  id, projectId: 'project-1', title: id, description: null, displayDate: null, sortValue,
  durationValue: null, durationUnit: null, importance: 'NORMAL', locationEntityId: null,
  documentId, metadata: {}, createdAt: date, updatedAt: date,
});
const state = (id: string, propertyKey: string, valueData: Record<string, unknown>, startsAtEventId: string | null, endsAtEventId: string | null = null) => ({
  id, projectId: 'project-1', subjectEntityId: 'hero', subjectName: 'Hero',
  propertyKey, valueEntityId: null, valueEntityName: null, valueData,
  startsAtEventId, endsAtEventId, notes: null, createdAt: date, updatedAt: date,
});

function snapshot(overrides: Partial<StoryCompilerSnapshot> = {}): StoryCompilerSnapshot {
  return {
    continuity: {
      entities: [{ id: 'hero', name: 'Hero', typeKey: 'CHARACTER', aliases: [] }],
      mentions: [], documents: [],
    } as unknown as StoryCompilerSnapshot['continuity'],
    timelineEvents: [event('before', 1), event('reveal', 2), event('after', 3)],
    timelineStates: [], timelineParticipations: [], narrativeFindings: [], reviewedDocumentIds: [],
    coverage: { continuity: true, timeline: true, knowledge: true, plot: true, promises: true },
    sourceWarning: null, plotThreads: [], plotBeats: [], canonContracts: [],
    projectDna: { pov: 'UNSET' } as unknown as StoryCompilerSnapshot['projectDna'],
    ...overrides,
  };
}

describe('Narrative Inspector projection', () => {
  it('uses the linked event, accepts a lone document event, and refuses to choose among multiple scenes', () => {
    const events = [event('scene-a', 1), event('scene-b', 2)];
    expect(inspectorInitialEvent(events, 'chapter-1', 'scene-b')?.id).toBe('scene-b');
    expect(inspectorInitialEvent([events[0]!], 'chapter-1', null)?.id).toBe('scene-a');
    expect(inspectorInitialEvent(events, 'chapter-1', null)).toBeNull();
    expect(inspectorInitialEvent([events[0]!], 'chapter-1', null, false)).toBeNull();
    expect(inspectorInitialEvent(events, 'chapter-1', 'scene-b', false)?.id).toBe('scene-b');
    expect(inspectorInitialEvent(events, null, null)).toBeNull();
  });

  it.each([
    ['KNOWS', 'reveal', 'KNOWS'],
    ['DOES_NOT_KNOW', 'reveal', 'DOES_NOT_KNOW'],
    ['SUSPECTS', 'reveal', 'SUSPECTS'],
  ] as const)('preserves explicit epistemic state %s with its source', (status, currentEvent, expected) => {
    const data = { fact: 'La llave está en el faro', factId: 'key-location', epistemicStatus: status, sourceEventId: 'reveal' };
    const model = snapshot({ timelineStates: [state('knowledge-1', 'KNOWLEDGE', data, 'reveal') as never] });
    const before = inspectorKnowledgeRows(model, 'hero', 'before')[0];
    const atReveal = inspectorKnowledgeRows(model, 'hero', currentEvent)[0];
    expect(before?.status).toBe('UNKNOWN');
    expect(atReveal?.status).toBe(expected);
    expect(atReveal?.sourceEventId).toBe('reveal');
  });

  it('does not infer knowledge from character mentions and marks an unknown scene as unknown', () => {
    const model = snapshot({
      continuity: { entities: [{ id: 'hero', name: 'Hero', typeKey: 'CHARACTER', aliases: [] }], mentions: [{ entityId: 'hero', documentId: 'chapter-1' }], documents: [] } as unknown as StoryCompilerSnapshot['continuity'],
      timelineStates: [state('knowledge-1', 'KNOWLEDGE', { fact: 'Secret', sourceEventId: 'reveal' }, 'reveal') as never],
    });
    expect(inspectorKnowledgeRows(model, 'unrelated-character', 'reveal')).toEqual([]);
    expect(inspectorKnowledgeRows(model, 'hero', null)[0]?.status).toBe('UNKNOWN');
  });

  it('respects story-time rather than chapter reading order for a flashback and treats unknown or simultaneous time honestly', () => {
    const flashback = event('flashback', 1, 'chapter-2');
    const reveal = event('reveal', 4, 'chapter-1');
    const simultaneous = event('same-moment', 4, 'chapter-3');
    const unknown = event('unplaced', null, 'chapter-4');
    const model = snapshot({
      timelineEvents: [flashback, reveal, simultaneous, unknown],
      timelineStates: [state('knowledge-1', 'KNOWLEDGE', { fact: 'A secret', sourceEventId: 'reveal' }, 'reveal') as never],
    });
    expect(inspectorKnowledgeRows(model, 'hero', 'flashback')[0]?.status).toBe('UNKNOWN');
    expect(inspectorKnowledgeRows(model, 'hero', 'reveal')[0]?.status).toBe('KNOWS');
    expect(inspectorKnowledgeRows(model, 'hero', 'same-moment')[0]?.status).toBe('KNOWS');
    expect(inspectorKnowledgeRows(model, 'hero', 'unplaced')[0]?.status).toBe('UNKNOWN');
  });

  it('shows only active checkpoint state, preserves simultaneous records, and excludes knowledge', () => {
    const model = snapshot({ timelineStates: [
      state('life', 'LIFE_STATUS', { status: 'INJURED' }, 'reveal') as never,
      state('location-a', 'LOCATION', { value: 'North tower' }, 'reveal') as never,
      state('location-b', 'LOCATION', { value: 'West tower' }, 'reveal') as never,
      state('old-life', 'LIFE_STATUS', { status: 'HEALTHY' }, 'before', 'reveal') as never,
      state('knowledge-1', 'KNOWLEDGE', { fact: 'Secret' }, 'reveal') as never,
    ] });
    const rows = inspectorStateRows(model, 'hero', 'reveal');
    expect(rows.map(row => row.id)).toEqual(['life', 'location-a', 'location-b']);
    expect(inspectorStateRows(model, 'hero', null)).toEqual([]);
  });

  it('limits threads to explicitly linked beats and retains intentional/open setup, payoff and promise states', () => {
    const model = snapshot({
      plotThreads: [
        { id: 'thread-1', projectId: 'project-1', title: 'La llave', threadType: 'MYSTERY', status: 'ACTIVE', description: null, colorToken: null, position: 0, metadata: {}, createdAt: date, updatedAt: date },
        { id: 'thread-2', projectId: 'project-1', title: 'Unrelated', threadType: 'SUBPLOT', status: 'ACTIVE', description: null, colorToken: null, position: 1, metadata: {}, createdAt: date, updatedAt: date },
      ],
      plotBeats: [
        { id: 'beat-1', projectId: 'project-1', storyThreadId: 'thread-1', documentId: 'chapter-1', timelineEventId: 'reveal', causedByBeatId: null, causalRelation: 'CAUSES', beatType: 'SETUP', description: 'La llave cambia de manos', position: 0, metadata: { setupStatus: 'INTENTIONAL', payoffBeatId: 'beat-2', maxGapDocuments: 4 }, createdAt: date, updatedAt: date },
        { id: 'beat-2', projectId: 'project-1', storyThreadId: 'thread-1', documentId: 'chapter-1', timelineEventId: 'reveal', causedByBeatId: null, causalRelation: 'CAUSES', beatType: 'PROMISE', description: 'La llave abrirá el archivo', position: 1, metadata: { promise: { status: 'OPEN', deadlineEventId: 'after' } }, createdAt: date, updatedAt: date },
        { id: 'beat-later', projectId: 'project-1', storyThreadId: 'thread-1', documentId: 'chapter-1', timelineEventId: 'after', causedByBeatId: null, causalRelation: 'CAUSES', beatType: 'RESOLUTION', description: 'Cierre posterior', position: 2, metadata: {}, createdAt: date, updatedAt: date },
        { id: 'beat-other', projectId: 'project-1', storyThreadId: 'thread-2', documentId: 'elsewhere', timelineEventId: 'after', causedByBeatId: null, causalRelation: 'CAUSES', beatType: 'SETUP', description: 'Otro beat', position: 0, metadata: {}, createdAt: date, updatedAt: date },
      ] as never,
    });
    const rows = inspectorThreadRows(model, 'reveal', 'chapter-1');
    expect(rows.map(row => row.id)).toEqual(['thread-1']);
    expect(rows[0]?.setups[0]?.status).toBe('INTENTIONAL');
    expect(rows[0]?.setups[0]?.payoffBeatId).toBe('beat-2');
    expect(rows[0]?.setups[0]?.payoffDocumentId).toBe('chapter-1');
    expect(rows[0]?.setups[0]?.payoffEventId).toBe('reveal');
    expect(rows[0]?.promises[0]?.status).toBe('OPEN');
    expect(rows[0]?.beats.map(beat => beat.id)).toEqual(['beat-1', 'beat-2']);
  });

  it('offers an existing document-editor route for source navigation only when a document is known', () => {
    const events = [event('reveal', 2, 'chapter-1'), event('detached', 3, null)];
    expect(inspectorSourceRoute('project-1', 'reveal', null, events)).toEqual(['/projects', 'project-1', 'documents', 'chapter-1', 'write']);
    expect(inspectorSourceRoute('project-1', 'detached', null, events)).toBeNull();
    expect(inspectorSourceRoute('project-1', null, 'chapter-2', events)).toEqual(['/projects', 'project-1', 'documents', 'chapter-2', 'write']);
  });

  it('surfaces only active compiler findings explicitly tied to the selected character and event', () => {
    const makeFinding = (id: string, status: string, entities: string[], eventId: string): StoryFinding => ({
      id, status, entities, title: id, message: 'Evidence-backed compiler note', severity: 'WARNING',
      sourceLocations: [{ documentId: 'chapter-1', sceneId: null, eventId, entityId: 'hero', from: null, to: null }],
    } as unknown as StoryFinding);
    const rows = inspectorFindingRows([
      makeFinding('active-match', 'ACTIVE', ['hero'], 'reveal'),
      makeFinding('accepted-match', 'ACCEPTED', ['hero'], 'reveal'),
      makeFinding('other-character', 'ACTIVE', ['other'], 'reveal'),
      makeFinding('other-scene', 'ACTIVE', ['hero'], 'after'),
    ], 'hero', 'reveal');
    expect(rows.map(row => row.id)).toEqual(['active-match']);
    expect(rows[0]?.documentId).toBe('chapter-1');
    expect(inspectorFindingRows([makeFinding('active-match', 'ACTIVE', ['hero'], 'reveal')], 'hero', null)).toEqual([]);
  });
});
