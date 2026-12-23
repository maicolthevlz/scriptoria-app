import { describe, expect, it } from 'vitest';

import { ContinuityContext } from '../continuity/continuity.models';
import { compileStoryFoundation } from './story-compiler.engine';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import {
  buildStoryWorldStateCheckpoints,
  buildStoryWorldStateCheckpointsIncremental,
} from './story-world-state';

const context: ContinuityContext = {
  documents: [{ id: 'c1', title: 'Uno', order: 1, wordCount: 100, version: 1 }],
  entities: [{ id: 'hero', name: 'Lina', typeKey: 'CHARACTER', enumeratedFields: [] }],
  mentions: [{ documentId: 'c1', entityId: 'hero' }],
  events: [],
  threads: [],
};

const snapshot = (): StoryCompilerSnapshot => ({
  continuity: context,
  timelineEvents: [],
  timelineStates: [],
  timelineParticipations: [],
  narrativeFindings: [],
  reviewedDocumentIds: [],
  coverage: { continuity: true, timeline: true, revision: false },
  sourceWarning: null,
});

describe('Story Compiler Phase 2', () => {
  it('reuses a compatible build when the hash-only snapshot did not change', () => {
    const first = compileStoryFoundation({ projectId: 'p1', context, snapshot: snapshot(), now: '2026-09-09T00:00:00Z' });
    const second = compileStoryFoundation({
      projectId: 'p1', context, snapshot: snapshot(), previousManifest: first.manifest,
      previousFindings: first.findings, now: '2026-09-09T00:01:00Z',
    });
    expect(second.manifest.executionMode).toBe('INCREMENTAL');
    expect(second.metrics.rulesExecuted).toBe(0);
    expect(second.metrics.rulesReused).toBeGreaterThan(0);
    expect(second.findings.map(item => item.fingerprint)).toEqual(first.findings.map(item => item.fingerprint));
  });

  it('runs only rules whose dependencies intersect a changed entity', () => {
    const first = compileStoryFoundation({ projectId: 'p1', context, snapshot: snapshot(), now: '2026-09-09T00:00:00Z' });
    const changedContext: ContinuityContext = {
      ...context,
      entities: [{ ...context.entities[0]!, name: 'Lina Vela' }],
    };
    const changedSnapshot = { ...snapshot(), continuity: changedContext };
    const second = compileStoryFoundation({
      projectId: 'p1', context: changedContext, snapshot: changedSnapshot,
      previousManifest: first.manifest, previousFindings: first.findings,
      now: '2026-09-09T00:01:00Z',
    });
    expect(second.plan.dirtyNodes.map(node => node.kind)).toContain('ENTITY');
    expect(second.metrics.rulesExecuted).toBeGreaterThan(0);
    expect(second.metrics.rulesExecuted).toBeLessThan(first.metrics.rulesExecuted);
  });

  it('keeps trusted delta builds equivalent and reuses the planner index when safe', () => {
    const first = compileStoryFoundation({
      projectId: 'p1', context, snapshot: snapshot(), now: '2026-09-09T00:00:00Z',
    });
    const changedContext: ContinuityContext = {
      ...context,
      entities: [{ ...context.entities[0]!, aliases: ['La Navegante'] }],
    };
    const changedSnapshot = { ...snapshot(), continuity: changedContext };
    const incremental = compileStoryFoundation({
      projectId: 'p1', context: changedContext, snapshot: changedSnapshot,
      previousManifest: first.manifest, previousFindings: first.findings,
      dirtyNodes: [{ kind: 'ENTITY', id: 'hero', entityId: 'hero', projectId: 'p1' }],
      dirtyNodesComplete: true, now: '2026-09-09T00:01:00Z',
    });
    const full = compileStoryFoundation({
      projectId: 'p1', context: changedContext, snapshot: changedSnapshot,
      now: '2026-09-09T00:01:00Z',
    });

    expect(incremental.manifest.dependencyIndex).toBe(first.manifest.dependencyIndex);
    expect(incremental.findings.map(item => item.fingerprint))
      .toEqual(full.findings.map(item => item.fingerprint));
    expect(incremental.summary).toEqual(full.summary);
  });

  it('detects a trusted source deletion without resolving findings by absence', () => {
    const first = compileStoryFoundation({
      projectId: 'p1', context, snapshot: snapshot(), now: '2026-09-09T00:00:00Z',
    });
    const changedContext: ContinuityContext = { ...context, mentions: [] };
    const changedSnapshot = { ...snapshot(), continuity: changedContext };
    const incremental = compileStoryFoundation({
      projectId: 'p1', context: changedContext, snapshot: changedSnapshot,
      previousManifest: first.manifest, previousFindings: first.findings,
      dirtyNodes: [{
        kind: 'MENTION', id: 'c1:hero', documentId: 'c1', entityId: 'hero', projectId: 'p1',
      }],
      dirtyNodesComplete: true, now: '2026-09-09T00:01:00Z',
    });
    const full = compileStoryFoundation({
      projectId: 'p1', context: changedContext, snapshot: changedSnapshot,
      now: '2026-09-09T00:01:00Z',
    });

    expect(incremental.findings.map(item => item.fingerprint))
      .toEqual(full.findings.map(item => item.fingerprint));
    expect(incremental.findings.some(item =>
      item.ruleId === 'REFERENCE_ENTITY_NEVER_MENTIONED_001')).toBe(true);
  });

  it('builds deterministic hash-only world-state checkpoints', () => {
    const events = [{
      id: 'e1', projectId: 'p1', title: 'Llegada', description: null, displayDate: null,
      sortValue: 1, durationValue: null, durationUnit: null, importance: 'NORMAL' as const,
      locationEntityId: null, documentId: 'c1', metadata: {}, createdAt: new Date(0), updatedAt: new Date(0),
    }];
    const states = [{
      id: 's1', projectId: 'p1', subjectEntityId: 'hero', subjectName: 'Lina', propertyKey: 'LOCATION' as const,
      valueEntityId: 'place', valueEntityName: 'Puerto', valueData: null, startsAtEventId: 'e1',
      endsAtEventId: null, notes: null, createdAt: new Date(0), updatedAt: new Date(0),
    }];
    const first = buildStoryWorldStateCheckpoints(events, states);
    const second = buildStoryWorldStateCheckpoints(events, states);
    expect(first).toEqual(second);
    expect(first[0]?.activeStateIds['hero']?.['LOCATION']).toEqual(['s1']);
    expect(JSON.stringify(first)).not.toContain('Puerto');
  });

  it('keeps simultaneous checkpoints deterministic and preserves multi-valued states', () => {
    const makeEvent = (id: string) => ({
      id, projectId: 'p1', title: id, description: null, displayDate: null,
      sortValue: 2, durationValue: null, durationUnit: null, importance: 'NORMAL' as const,
      locationEntityId: null, documentId: 'c1', metadata: {},
      createdAt: new Date(id === 'a' ? 99 : 1), updatedAt: new Date(0),
    });
    const makeState = (id: string, propertyKey: 'POWER_ACQUIRED' | 'RELATIONSHIP') => ({
      id, projectId: 'p1', subjectEntityId: 'hero', subjectName: 'Lina', propertyKey,
      valueEntityId: id, valueEntityName: id, valueData: null, startsAtEventId: 'a',
      endsAtEventId: null, notes: null, createdAt: new Date(0), updatedAt: new Date(0),
    });
    const events = [makeEvent('b'), makeEvent('a')];
    const states = [
      makeState('power-b', 'POWER_ACQUIRED'),
      makeState('relationship', 'RELATIONSHIP'),
      makeState('power-a', 'POWER_ACQUIRED'),
    ];

    const first = buildStoryWorldStateCheckpoints(events, states);
    const permuted = buildStoryWorldStateCheckpoints([...events].reverse(), [...states].reverse());

    expect(permuted).toEqual(first);
    expect(first[0]?.order).toBe(first[1]?.order);
    expect(first[0]?.activeStateIds['hero']?.['POWER_ACQUIRED'])
      .toEqual(['power-a', 'power-b']);
  });

  it('reuses the checkpoint prefix and remains equivalent after a late state change', () => {
    const events = Array.from({ length: 6 }, (_, index) => ({
      id: `e${index}`, projectId: 'p1', title: `Evento ${index}`, description: null,
      displayDate: null, sortValue: index, durationValue: null, durationUnit: null,
      importance: 'NORMAL' as const, locationEntityId: null, documentId: 'c1',
      metadata: {}, createdAt: new Date(index), updatedAt: new Date(index),
    }));
    const previousStates = [{
      id: 'late', projectId: 'p1', subjectEntityId: 'hero', subjectName: 'Lina',
      propertyKey: 'LOCATION' as const, valueEntityId: 'place-a', valueEntityName: 'A',
      valueData: null, startsAtEventId: 'e4', endsAtEventId: null, notes: null,
      createdAt: new Date(0), updatedAt: new Date(0),
    }];
    const states = [{
      ...previousStates[0]!,
      valueEntityId: 'place-b',
      valueEntityName: 'B',
      startsAtEventId: 'e3',
    }];
    const previous = buildStoryWorldStateCheckpoints(events, previousStates);
    const incremental = buildStoryWorldStateCheckpointsIncremental(
      events,
      states,
      events,
      previousStates,
      previous,
      ['late'],
    );
    const full = buildStoryWorldStateCheckpoints(events, states);

    expect(incremental.mode).toBe('INCREMENTAL');
    expect(incremental.reusedCheckpoints).toBe(3);
    expect(incremental.checkpoints).toEqual(full);
  });
});
