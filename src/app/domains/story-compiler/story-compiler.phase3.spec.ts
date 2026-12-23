import { describe, expect, it } from 'vitest';

import { ContinuityContext } from '../continuity/continuity.models';
import { EMPTY_PROJECT_DNA } from '../project-context/project-context.models';
import { ContinuityState, TimelineEvent, TimelineParticipation } from '../timeline/timeline.models';
import { compileStoryFoundation } from './story-compiler.engine';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import { storyKnowledgeFactId } from './story-knowledge';

const events: TimelineEvent[] = [
  event('e1', 1, 'c1'),
  event('e2', 2, 'c2'),
  event('e3', 3, 'c3'),
];

const context: ContinuityContext = {
  documents: [
    { id: 'c1', title: 'Uno', order: 1, wordCount: 100 },
    { id: 'c2', title: 'Dos', order: 2, wordCount: 100 },
    { id: 'c3', title: 'Tres', order: 3, wordCount: 100 },
  ],
  entities: [
    { id: 'ana', name: 'Ana', aliases: ['La Vigía'], typeKey: 'CHARACTER', enumeratedFields: [] },
    { id: 'bruno', name: 'Bruno', aliases: [], typeKey: 'CHARACTER', enumeratedFields: [] },
  ],
  mentions: [
    { documentId: 'c1', entityId: 'ana', roles: ['POV'] },
    { documentId: 'c1', entityId: 'bruno', roles: ['MENTIONED'] },
  ],
  events: events.map(item => ({
    id: item.id, title: item.title, sortValue: item.sortValue, documentId: item.documentId,
    roles: {}, narrativeMode: 'CANONICAL',
  })),
  threads: [],
};

describe('Story Compiler Phase 3 advanced continuity', () => {
  it('detects a deterministic knowledge leak before acquisition', () => {
    const fact = storyKnowledgeFactId('El heredero sigue vivo');
    const snapshot = createSnapshot({
      states: [knowledgeState('k1', 'ana', 'e2', fact, 'KNOWS')],
      participations: [knowledgeUse('e1', 'ana', fact, 'USES_KNOWLEDGE')],
    });
    const build = compileStoryFoundation({ projectId: 'p1', context, snapshot, now: '2026-09-09T00:00:00Z' });
    expect(build.findings.map(item => item.ruleId)).toContain('KNOWLEDGE_USE_BEFORE_ACQUISITION_001');
    expect(build.metrics.knowledgeFacts).toBe(1);
    expect(build.metrics.knowledgeAssertions).toBe(1);
  });

  it('accepts beliefs and suspicions as explicit knowledge states without over-reporting', () => {
    const fact = storyKnowledgeFactId('La torre está vacía');
    const snapshot = createSnapshot({
      states: [knowledgeState('k1', 'ana', 'e1', fact, 'SUSPECTS')],
      participations: [knowledgeUse('e2', 'ana', fact, 'USES_KNOWLEDGE')],
    });
    const build = compileStoryFoundation({ projectId: 'p1', context, snapshot, now: '2026-09-09T00:00:00Z' });
    expect(build.findings.some(item => item.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001')).toBe(false);
  });

  it.each([
    ['before', 0, true],
    ['start', 1, false],
    ['between', 2, false],
    ['end', 3, true],
    ['after', 4, true],
  ] as const)('uses half-open knowledge boundaries at %s', (eventId, sortValue, shouldFindLeak) => {
    const fact = storyKnowledgeFactId('La llave existe');
    const boundaryEvents = [
      event('before', 0, 'c1'),
      event('start', 1, 'c1'),
      event('between', 2, 'c2'),
      event('end', 3, 'c3'),
      event('after', 4, 'c3'),
    ];
    const knowledge = knowledgeState('bounded', 'ana', 'start', fact, 'KNOWS');
    const build = compileStoryFoundation({
      projectId: 'p1',
      context,
      snapshot: createSnapshot({
        events: boundaryEvents,
        states: [{ ...knowledge, endsAtEventId: 'end' }],
        participations: [knowledgeUse(eventId, 'ana', fact, 'USES_KNOWLEDGE')],
      }),
      now: '2026-09-09T00:00:00Z',
    });
    expect(build.findings.some(
      finding => finding.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001',
    )).toBe(shouldFindLeak);
    expect(sortValue).toBe(boundaryEvents.find(item => item.id === eventId)?.sortValue);
  });

  it('detects overlapping knows/does-not-know states and a premature reader reveal', () => {
    const fact = storyKnowledgeFactId('Bruno es el heredero');
    const snapshot = createSnapshot({
      states: [
        knowledgeState('k1', 'ana', 'e1', fact, 'DOES_NOT_KNOW', { readerRevealEventId: 'e3', kind: 'SECRET', isSecret: true }),
        knowledgeState('k2', 'ana', 'e2', fact, 'KNOWS', { readerRevealEventId: 'e3', kind: 'SECRET', isSecret: true }),
      ],
      participations: [knowledgeUse('e2', 'ana', fact, 'REVEALS_SECRET')],
    });
    const build = compileStoryFoundation({ projectId: 'p1', context, snapshot, now: '2026-09-09T00:00:00Z' });
    expect(build.findings.map(item => item.ruleId)).toEqual(expect.arrayContaining([
      'KNOWLEDGE_STATE_CONFLICT_001',
      'SECRET_PREMATURE_REVEAL_001',
    ]));
  });

  it('detects alias collisions without scanning manuscript prose', () => {
    const aliasedContext: ContinuityContext = {
      ...context,
      entities: [
        context.entities[0]!,
        { ...context.entities[1]!, aliases: ['la vigia'] },
      ],
    };
    const snapshot = createSnapshot({ context: aliasedContext });
    const build = compileStoryFoundation({ projectId: 'p1', context: aliasedContext, snapshot, now: '2026-09-09T00:00:00Z' });
    expect(build.findings.some(item => item.ruleId === 'ALIAS_AMBIGUOUS_COLLISION_001')).toBe(true);
    expect(build.metrics.aliasesIndexed).toBe(2);
  });

  it('detects an explicit private-state leak outside the chapter POV', () => {
    const fact = storyKnowledgeFactId('Ana teme al mar');
    const snapshot = createSnapshot({
      projectPov: 'THIRD_LIMITED',
      states: [knowledgeState('k1', 'bruno', 'e1', fact, 'KNOWS')],
      participations: [{
        ...knowledgeUse('e1', 'bruno', fact, 'USES_KNOWLEDGE'),
        metadata: { knowledgeFactId: fact, perspectiveAssertion: true },
      }],
    });
    const build = compileStoryFoundation({ projectId: 'p1', context, snapshot, now: '2026-09-09T00:00:00Z' });
    expect(build.findings.some(item => item.ruleId === 'POV_PRIVATE_STATE_LEAK_001')).toBe(true);
  });

  it('tracks secret identities through alias knowledge', () => {
    const fact = storyKnowledgeFactId('La Vigía es Ana');
    const snapshot = createSnapshot({
      states: [knowledgeState('k1', 'bruno', 'e2', fact, 'KNOWS', {
        kind: 'ALIAS', aliasEntityId: 'ana', alias: 'La Vigía',
      })],
      participations: [knowledgeUse('e1', 'bruno', fact, 'USES_ALIAS')],
    });
    const build = compileStoryFoundation({ projectId: 'p1', context, snapshot, now: '2026-09-09T00:00:00Z' });
    expect(build.findings.some(item => item.ruleId === 'ALIAS_UNKNOWN_USE_001')).toBe(true);
  });

  it('flags multiple explicit POV links only for a limited project', () => {
    const multiplePov: ContinuityContext = {
      ...context,
      mentions: [
        { documentId: 'c1', entityId: 'ana', roles: ['POV'] },
        { documentId: 'c1', entityId: 'bruno', roles: ['POV'] },
      ],
    };
    const snapshot = createSnapshot({ context: multiplePov, projectPov: 'THIRD_LIMITED' });
    const build = compileStoryFoundation({ projectId: 'p1', context: multiplePov, snapshot, now: '2026-09-09T00:00:00Z' });
    expect(build.findings.some(item => item.ruleId === 'POV_MULTIPLE_VIEWPOINTS_001')).toBe(true);
  });

  it('keeps Phase 3 rules unavailable when the rolling snapshot lacks coverage', () => {
    const partial = createSnapshot({ coverage: false });
    const build = compileStoryFoundation({ projectId: 'p1', context, snapshot: partial, now: '2026-09-09T00:00:00Z' });
    expect(build.manifest.executedRuleIds.some(id => id.startsWith('KNOWLEDGE_'))).toBe(false);
    expect(build.sections.find(section => section.category === 'KNOWLEDGE')?.coverage).toBe('NOT_RUN');
  });

  it('invalidates only knowledge-dependent rules when an epistemic state changes', () => {
    const fact = storyKnowledgeFactId('El mapa es falso');
    const firstSnapshot = createSnapshot({ states: [knowledgeState('k1', 'ana', 'e1', fact, 'BELIEVES')] });
    const first = compileStoryFoundation({
      projectId: 'p1', context, snapshot: firstSnapshot, now: '2026-09-09T00:00:00Z',
    });
    const changedSnapshot = createSnapshot({ states: [knowledgeState('k1', 'ana', 'e1', fact, 'KNOWS')] });
    const second = compileStoryFoundation({
      projectId: 'p1', context, snapshot: changedSnapshot,
      previousManifest: first.manifest, previousFindings: first.findings,
      now: '2026-09-09T00:01:00Z',
    });
    expect(second.plan.dirtyNodes.map(node => node.kind)).toContain('KNOWLEDGE');
    expect(second.manifest.executionMode).toBe('INCREMENTAL');
    expect(second.manifest.executedRuleIds).toContain('KNOWLEDGE_STATE_CONFLICT_001');
    expect(second.manifest.executedRuleIds).not.toContain('CANON_ENTITY_FIELD_CONTRADICTION_001');
  });
});

function createSnapshot(input: {
  context?: ContinuityContext;
  states?: ContinuityState[];
  participations?: TimelineParticipation[];
  projectPov?: 'THIRD_LIMITED' | 'UNSET';
  coverage?: boolean;
  events?: TimelineEvent[];
} = {}): StoryCompilerSnapshot {
  const advanced = input.coverage !== false;
  return {
    continuity: input.context ?? context,
    timelineEvents: input.events ?? events,
    timelineStates: input.states ?? [],
    timelineParticipations: input.participations ?? [],
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: {
      continuity: true, timeline: true, revision: false,
      knowledge: advanced, aliases: advanced, pov: advanced,
    },
    sourceWarning: null,
    projectDna: { ...EMPTY_PROJECT_DNA, pov: input.projectPov ?? 'UNSET' },
  };
}

function event(id: string, sortValue: number, documentId: string): TimelineEvent {
  return {
    id, projectId: 'p1', title: id, description: null, displayDate: null, sortValue,
    durationValue: null, durationUnit: null, importance: 'NORMAL', locationEntityId: null,
    documentId, metadata: {}, createdAt: new Date(sortValue), updatedAt: new Date(sortValue),
  };
}

function knowledgeState(
  id: string,
  characterId: string,
  startsAtEventId: string,
  factId: string,
  epistemicStatus: string,
  extra: Record<string, unknown> = {},
): ContinuityState {
  return {
    id, projectId: 'p1', subjectEntityId: characterId, subjectName: characterId,
    propertyKey: 'KNOWLEDGE', valueEntityId: null, valueEntityName: null,
    valueData: { fact: 'Hecho de prueba', factId, epistemicStatus, ...extra },
    startsAtEventId, endsAtEventId: null, notes: null, createdAt: new Date(0), updatedAt: new Date(0),
  };
}

function knowledgeUse(
  eventId: string,
  entityId: string,
  factId: string,
  role: 'USES_KNOWLEDGE' | 'REVEALS_SECRET' | 'USES_ALIAS',
): TimelineParticipation {
  return {
    eventId, entityId, entityName: entityId, entityType: 'CHARACTER', role,
    metadata: { knowledgeFactId: factId },
  };
}
