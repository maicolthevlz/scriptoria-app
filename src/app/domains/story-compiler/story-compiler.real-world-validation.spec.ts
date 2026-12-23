import { describe, expect, it } from 'vitest';

import { buildNarrativeContext } from '../assistant/narrative-context.models';
import { compileNarrativePrompt } from '../assistant/narrative-prompt.compiler';
import type { ContinuityContext } from '../continuity/continuity.models';
import type { StoryBeat, StoryThread } from '../plot/plot.models';
import { EMPTY_PROJECT_DNA } from '../project-context/project-context.models';
import type { ContinuityState, TimelineEvent, TimelineParticipation } from '../timeline/timeline.models';
import { compileStoryFoundation } from './story-compiler.engine';
import type { StoryCompilerBuild } from './story-compiler.models';
import type { StoryCompilerExecution } from './story-compiler.service';
import { normalizeStoryCompilerSnapshot, type StoryCompilerSnapshot } from './story-compiler.snapshot';
import type { StoryCanonContract } from './story-intelligence.models';
import { storyKnowledgeFactId } from './story-knowledge';
import { inspectorKnowledgeRows } from './narrative-inspector.models';
import { adaptStoryNarrativeSources, addCanonicalNarrativePresence } from './story-narrative-units';
import {
  createStoryValidationCorpus,
  scaleStoryValidationProfile,
  STORY_VALIDATION_PROFILES,
} from './story-compiler.validation-corpus';
import {
  evaluateStoryValidation,
  type StoryValidationCase,
  type StoryValidationExpectation,
} from './story-compiler.validation';

const NOW = '2026-10-04T12:00:00.000Z';
const PROJECT_ID = 'p2-4-validation';
const DOCUMENTS = Array.from({ length: 10 }, (_, index) => ({
  id: `c${index + 1}`,
  title: `Chapter ${index + 1}`,
  order: index + 1,
  wordCount: 800,
  version: 1,
}));
const CONTEXT: ContinuityContext = {
  documents: DOCUMENTS,
  entities: [
    { id: 'ana', name: 'Ana', aliases: ['The Watcher'], typeKey: 'CHARACTER', enumeratedFields: [] },
    { id: 'bruno', name: 'Bruno', aliases: [], typeKey: 'CHARACTER', enumeratedFields: [] },
    { id: 'key', name: 'Black Key', aliases: [], typeKey: 'OBJECT', enumeratedFields: [] },
    { id: 'fire', name: 'Sacred Fire', aliases: [], typeKey: 'POWER', enumeratedFields: [] },
    { id: 'north', name: 'North Tower', aliases: [], typeKey: 'PLACE', enumeratedFields: [] },
    { id: 'south', name: 'South Tower', aliases: [], typeKey: 'PLACE', enumeratedFields: [] },
  ],
  mentions: [
    { documentId: 'c1', entityId: 'ana', roles: ['POV', 'PRESENT'] },
    { documentId: 'c2', entityId: 'bruno', roles: ['PRESENT'] },
  ],
  events: Array.from({ length: 10 }, (_, index) => ({
    id: `e${index + 1}`,
    title: `Event ${index + 1}`,
    sortValue: index + 1,
    documentId: `c${index + 1}`,
    roles: {},
    narrativeMode: 'CANONICAL' as const,
  })),
  threads: [],
};
const EVENTS = Array.from({ length: 10 }, (_, index) => event(
  `e${index + 1}`,
  index + 1,
  `c${index + 1}`,
));

describe('P2.4 real-world validation harness', () => {
  it('scores only predeclared truth labels and excludes indeterminate/out-of-coverage cases', () => {
    const metrics = evaluateStoryValidation([
      validationCase('mixed', ['RULE_TP', 'RULE_FP'], [
        label('RULE_TP', 'FINDING'),
        label('RULE_FP', 'NO_FINDING'),
        label('RULE_FN', 'FINDING'),
        label('RULE_TN', 'NO_FINDING'),
        label('RULE_I', 'INDETERMINATE'),
        label('RULE_O', 'OUT_OF_COVERAGE'),
      ]),
    ]);
    expect(metrics).toEqual({
      truePositives: 1,
      falsePositives: 1,
      falseNegatives: 1,
      trueNegatives: 1,
      indeterminate: 1,
      outOfCoverage: 1,
      precision: 0.5,
      recall: 0.5,
    });
  });

  it('constructs the required small, medium and complex corpora and compiles them without engine errors', () => {
    for (const profile of Object.values(STORY_VALIDATION_PROFILES)) {
      const corpus = createStoryValidationCorpus(profile);
      expect(corpus.context.documents).toHaveLength(profile.chapters);
      expect(corpus.context.entities.filter(entity => entity.typeKey === 'CHARACTER')).toHaveLength(profile.characters);
      expect(corpus.context.entities.filter(entity => entity.typeKey === 'PLACE')).toHaveLength(profile.locations);
      expect(corpus.context.events).toHaveLength(profile.events);
      expect(corpus.context.threads).toHaveLength(profile.threads);
      expect(corpus.annotationEffort.totalStructuredAnnotations).toBe(
        profile.characters + profile.events * 2,
      );
      const build = compileStoryFoundation({
        projectId: `corpus-${profile.kind.toLowerCase()}`,
        context: corpus.context,
        snapshot: corpus.snapshot,
        now: NOW,
      });
      expect(build.metrics.engineErrors).toBe(0);
      expect(build.summary.coverage).toBe('PARTIAL');
    }
  });

  it('creates bounded proportional scale corpora at 500, 1,000 and 2,000 units', () => {
    for (const units of [500, 1_000, 2_000] as const) {
      const profile = scaleStoryValidationProfile(units);
      const corpus = createStoryValidationCorpus(profile);
      expect(corpus.context.documents).toHaveLength(units);
      expect(corpus.context.events).toHaveLength(units * 2);
      expect(corpus.snapshot.timelineEvents).toHaveLength(units * 2);
      expect(corpus.annotationEffort.totalStructuredAnnotations).toBeGreaterThan(units * 4);
    }
  });

  it('measures deterministic continuity scenarios against an explicit truth set', () => {
    const factId = storyKnowledgeFactId('The heir is alive');
    const cases: StoryValidationCase[] = [];

    cases.push(runCase('knowledge-before-acquisition', snapshot({
      states: [state('knowledge', 'ana', 'KNOWLEDGE', 'e3', null, null, {
        fact: 'The heir is alive', factId, epistemicStatus: 'KNOWS', kind: 'SECRET', isSecret: true,
      })],
      participations: [participation('e1', 'ana', 'USES_KNOWLEDGE', { knowledgeFactId: factId })],
    }), [label('KNOWLEDGE_USE_BEFORE_ACQUISITION_001', 'FINDING')]));

    cases.push(runCase('explicit-suspicion', snapshot({
      states: [state('suspicion', 'ana', 'KNOWLEDGE', 'e1', null, null, {
        fact: 'The heir is alive', factId, epistemicStatus: 'SUSPECTS', kind: 'SECRET', isSecret: true,
      })],
      participations: [participation('e2', 'ana', 'USES_KNOWLEDGE', { knowledgeFactId: factId })],
    }), [label('KNOWLEDGE_USE_BEFORE_ACQUISITION_001', 'NO_FINDING')]));

    const dead = state('dead', 'ana', 'LIFE_STATUS', 'e2', null, null, { status: 'DEAD' });
    cases.push(runCase('physical-appearance-after-death', snapshot({
      states: [dead], participations: [participation('e4', 'ana', 'PARTICIPANT')],
    }), [label('CHARACTER_DEAD_APPEARANCE_001', 'FINDING')]));
    cases.push(runCase('flashback-after-death', snapshot({
      events: EVENTS.map(item => item.id === 'e4'
        ? { ...item, sortValue: 1.5, metadata: { narrativeMode: 'FLASHBACK' } }
        : item),
      states: [dead], participations: [participation('e4', 'ana', 'PARTICIPANT')],
    }), [label('CHARACTER_DEAD_APPEARANCE_001', 'NO_FINDING')]));
    cases.push(runCase('annotated-post-death-exception', snapshot({
      states: [dead],
      participations: [participation('e4', 'ana', 'PARTICIPANT', { postDeathException: true })],
    }), [label('CHARACTER_DEAD_APPEARANCE_001', 'NO_FINDING')]));

    cases.push(runCase('power-before-acquisition', snapshot({
      participations: [participation('e2', 'ana', 'USES_POWER', { powerEntityId: 'fire' })],
    }), [label('CHARACTER_POWER_ACQUISITION_001', 'FINDING')]));
    cases.push(runCase('power-after-acquisition', snapshot({
      states: [state('power', 'ana', 'POWER_ACQUIRED', 'e1', null, 'fire')],
      participations: [participation('e2', 'ana', 'USES_POWER', { powerEntityId: 'fire' })],
    }), [label('CHARACTER_POWER_ACQUISITION_001', 'NO_FINDING')]));

    cases.push(runCase('simultaneous-incompatible-locations', snapshot({
      states: [
        state('north-state', 'ana', 'LOCATION', 'e1', 'e4', 'north'),
        state('south-state', 'ana', 'LOCATION', 'e2', 'e3', 'south'),
      ],
    }), [label('TIMELINE_CHARACTER_LOCATION_001', 'FINDING')]));
    cases.push(runCase('same-location-overlap', snapshot({
      states: [
        state('north-a', 'ana', 'LOCATION', 'e1', 'e4', 'north'),
        state('north-b', 'ana', 'LOCATION', 'e2', 'e3', 'north'),
      ],
    }), [label('TIMELINE_CHARACTER_LOCATION_001', 'NO_FINDING')]));

    cases.push(runCase('exclusive-relationship-conflict', snapshot({
      states: [
        state('ally', 'ana', 'RELATIONSHIP', 'e1', 'e4', 'bruno', { exclusive: true, relationshipKey: 'alignment', label: 'alignment' }),
        state('enemy', 'ana', 'RELATIONSHIP', 'e2', 'e3', 'key', { exclusive: true, relationshipKey: 'alignment', label: 'alignment' }),
      ],
    }), [label('RELATIONSHIP_EXCLUSIVE_CONFLICT_001', 'FINDING')]));

    cases.push(runCase('canon-violation', snapshot({
      events: EVENTS.map(item => item.id === 'e2' ? {
        ...item,
        metadata: { canonObservations: [{ contractKey: 'sacred-fire', expectedVersion: 1, outcome: 'VIOLATED', entityIds: ['ana'] }] },
      } : item),
      contracts: [contract('sacred-fire')],
    }), [label('CANON_CONTRACT_VIOLATION_001', 'FINDING')]));

    const mainThread = thread('main');
    cases.push(runCase('broken-causal-reference', snapshot({
      plotThreads: [mainThread],
      plotBeats: [beat('effect', 'main', 'EFFECT', 'c2', { causedByBeatId: 'missing' })],
    }), [label('CAUSAL_BROKEN_CHAIN_001', 'FINDING')]));
    cases.push(runCase('flashback-cause-precedes-effect-in-story-time', snapshot({
      events: [
        event('effect-event', 2, 'c1'),
        event('cause-event', 1, 'c3', { narrativeMode: 'FLASHBACK' }),
      ],
      plotThreads: [mainThread],
      plotBeats: [
        beat('cause', 'main', 'CAUSE', 'c3', { timelineEventId: 'cause-event' }),
        beat('effect', 'main', 'EFFECT', 'c1', { causedByBeatId: 'cause', timelineEventId: 'effect-event' }),
      ],
    }), [label('CAUSAL_ORDER_CONFLICT_001', 'NO_FINDING')]));

    cases.push(runCase('genuinely-forgotten-setup', snapshot({
      plotThreads: [mainThread],
      plotBeats: [beat('setup', 'main', 'SETUP', 'c1', { metadata: { setupStatus: 'OPEN', maxGapDocuments: 2 } })],
    }), [label('SETUP_OPEN_TOO_LONG_001', 'FINDING')]));
    cases.push(runCase('intentional-linked-payoff', snapshot({
      plotThreads: [{ ...mainThread, status: 'RESOLVED' }],
      plotBeats: [
        beat('setup', 'main', 'SETUP', 'c1', { metadata: { setupStatus: 'RESOLVED', payoffBeatId: 'payoff' } }),
        beat('payoff', 'main', 'FULFILLMENT', 'c3', { causedByBeatId: 'setup' }),
      ],
    }), [label('SETUP_OPEN_TOO_LONG_001', 'NO_FINDING')]));
    cases.push(runCase('overdue-declared-promise', snapshot({
      plotThreads: [mainThread],
      plotBeats: [beat('promise', 'main', 'PROMISE', 'c1', {
        metadata: { promise: { status: 'OPEN', deadlineEventId: 'e2' } },
      })],
    }), [label('NARRATIVE_PROMISE_OVERDUE_001', 'FINDING')]));

    cases.push(validationCase('unreliable-narrator-free-prose', [], [
      label('POV_PRIVATE_STATE_LEAK_001', 'INDETERMINATE'),
    ]));
    cases.push(validationCase('unannotated-secret-in-free-prose', [], [
      label('KNOWLEDGE_USE_BEFORE_ACQUISITION_001', 'OUT_OF_COVERAGE'),
    ]));

    const disagreements = cases.flatMap(item => {
      const observed = new Set(item.findings.map(finding => finding.ruleId));
      return item.labels.flatMap(itemLabel => {
        if (itemLabel.expectation === 'FINDING' && !observed.has(itemLabel.ruleId))
          return [`${item.id}:missing:${itemLabel.ruleId}`];
        if (itemLabel.expectation === 'NO_FINDING' && observed.has(itemLabel.ruleId))
          return [`${item.id}:unexpected:${itemLabel.ruleId}`];
        return [];
      });
    });
    expect(disagreements).toEqual([]);
    const metrics = evaluateStoryValidation(cases);
    expect(metrics).toEqual({
      truePositives: 9,
      falsePositives: 0,
      falseNegatives: 0,
      trueNegatives: 7,
      indeterminate: 1,
      outOfCoverage: 1,
      precision: 1,
      recall: 1,
    });
  });

  it('keeps Compiler, Inspector and La Musa coherent after correction, incremental rebuild and reload', () => {
    const factId = storyKnowledgeFactId('The archive contains the real testament');
    const futureKnowledge = state('testament-knowledge', 'ana', 'KNOWLEDGE', 'e3', null, null, {
      fact: 'The archive contains the real testament',
      factId,
      epistemicStatus: 'KNOWS',
      kind: 'SECRET',
      isSecret: true,
    });
    const initialSnapshot = snapshot({
      states: [futureKnowledge],
      participations: [participation('e1', 'ana', 'USES_KNOWLEDGE', { knowledgeFactId: factId })],
    });
    const initialBuild = compileStoryFoundation({
      projectId: PROJECT_ID,
      context: CONTEXT,
      snapshot: initialSnapshot,
      now: NOW,
    });
    expect(initialBuild.findings.some(
      finding => finding.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001' && finding.status === 'ACTIVE',
    )).toBe(true);
    expect(inspectorKnowledgeRows(initialSnapshot, 'ana', 'e1')[0]?.status).toBe('UNKNOWN');

    const initialContext = contextFor(initialSnapshot, initialBuild, 'c1', 'e1');
    const initialPrompt = compileNarrativePrompt(initialContext, '', 'Continue without contradicting the registered facts.');
    expect(initialContext.story.findings.some(
      finding => finding.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001',
    )).toBe(true);
    expect(ruleOccurrences(initialPrompt, 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001')).toBe(2);

    const correctedSnapshot = snapshot({
      states: [{ ...futureKnowledge, startsAtEventId: 'e1' }],
      participations: [participation('e2', 'ana', 'USES_KNOWLEDGE', { knowledgeFactId: factId })],
    });
    const correctedBuild = compileStoryFoundation({
      projectId: PROJECT_ID,
      context: CONTEXT,
      snapshot: correctedSnapshot,
      previousManifest: initialBuild.manifest,
      previousFindings: initialBuild.findings,
      dirtyNodes: [{ kind: 'KNOWLEDGE', id: futureKnowledge.id, entityId: 'ana', projectId: PROJECT_ID }],
      dirtyNodesComplete: true,
      now: '2026-10-04T12:01:00.000Z',
    });
    expect(correctedBuild.manifest.executionMode).toBe('INCREMENTAL');
    expect(correctedBuild.findings.some(
      finding => finding.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001' && finding.status === 'ACTIVE',
    )).toBe(false);
    expect(correctedBuild.resolvedFindings.some(
      finding => finding.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001',
    )).toBe(true);
    expect(inspectorKnowledgeRows(correctedSnapshot, 'ana', 'e2')[0]?.status).toBe('KNOWS');

    const correctedContext = contextFor(correctedSnapshot, correctedBuild, 'c2', 'e2');
    const correctedPrompt = compileNarrativePrompt(correctedContext, '', 'Continue without contradicting the registered facts.');
    expect(correctedContext.story.findings.some(
      finding => finding.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001',
    )).toBe(false);
    // The rule remains listed once under coverage; it is absent from active findings.
    expect(ruleOccurrences(correctedPrompt, 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001')).toBe(1);
    expect(correctedContext.fingerprint).not.toBe(initialContext.fingerprint);

    const reloadedSnapshot = normalizeStoryCompilerSnapshot(
      JSON.parse(JSON.stringify(correctedSnapshot)) as unknown,
    );
    const reloadedBuild = compileStoryFoundation({
      projectId: PROJECT_ID,
      context: reloadedSnapshot.continuity,
      snapshot: reloadedSnapshot,
      now: '2026-10-04T12:02:00.000Z',
    });
    expect(reloadedBuild.findings.some(
      finding => finding.ruleId === 'KNOWLEDGE_USE_BEFORE_ACQUISITION_001' && finding.status === 'ACTIVE',
    )).toBe(false);
    expect(inspectorKnowledgeRows(reloadedSnapshot, 'ana', 'e2')[0]?.status).toBe('KNOWS');
  });

  it.each([
    ['novel', 'CHAPTER', {}],
    ['screenplay', 'SCENE', { specializedEditor: { act: 'II', location: 'Tower' } }],
    ['theatre', 'SCENE', { specializedEditor: { act: 'Act II', moment: 'Night' } }],
    ['manga', 'PANEL', { manga: { dialogue: 'I know.', characterIds: ['ana'] } }],
    ['comic', 'PANEL', { manga: { narration: 'The secret returns.', characterIds: ['ana'] } }],
    ['webtoon', 'SEQUENCE', { specializedEditor: { sequenceItems: [{ id: 'panel-1', kind: 'PANEL', title: 'Reveal', detail: 'I know.' }] } }],
    ['podcast', 'SEQUENCE', { specializedEditor: { sequenceItems: [{ id: 'turn-1', kind: 'TRANSITION', title: 'Reveal', detail: 'The host knows.' }] } }],
    ['memoir', 'CHAPTER', {}],
  ] as const)('preserves the same explicit presence fact for %s when representable', (_format, documentType, metadata) => {
    const isChapter = documentType === 'CHAPTER';
    const documents = [
      documentRow('root', 'CHAPTER', null, {}, []),
      ...(!isChapter
        ? [documentRow('unit', documentType, 'root', metadata, [{ entityId: 'ana', roles: ['PRESENT'] }])]
        : []),
    ];
    if (isChapter) documents[0] = documentRow('root', 'CHAPTER', null, metadata, [{ entityId: 'ana', roles: ['PRESENT'] }]);
    const sourceId = isChapter ? 'root' : 'unit';
    const timeline = [event('format-event', 1, sourceId)];
    const adapted = adaptStoryNarrativeSources(
      { projectId: PROJECT_ID, documents, totalDocuments: documents.length },
      PROJECT_ID,
      timeline,
      new Set(['ana']),
    );
    const base: ContinuityContext = {
      documents: [{ id: 'root', title: 'Root', order: 1, wordCount: 20 }],
      entities: [{ id: 'ana', name: 'Ana', typeKey: 'CHARACTER', enumeratedFields: [] }],
      mentions: [], events: [], threads: [],
    };
    const projected = addCanonicalNarrativePresence(base, adapted.units, timeline, PROJECT_ID);
    expect(projected.mentions).toContainEqual({ documentId: 'root', entityId: 'ana', roles: ['PRESENT'] });
  });
});

function runCase(
  id: string,
  compilerSnapshot: StoryCompilerSnapshot,
  labels: StoryValidationCase['labels'],
): StoryValidationCase {
  const build = compileStoryFoundation({ projectId: PROJECT_ID, context: compilerSnapshot.continuity, snapshot: compilerSnapshot, now: NOW });
  return { id, labels, findings: build.findings };
}

function contextFor(
  compilerSnapshot: StoryCompilerSnapshot,
  build: StoryCompilerBuild,
  documentId: string,
  linkedEventId: string,
) {
  const execution = {
    context: compilerSnapshot.continuity,
    snapshot: compilerSnapshot,
    build,
    snapshotSource: 'LIVE',
  } as unknown as StoryCompilerExecution;
  return buildNarrativeContext({
    profile: 'CONTINUATION',
    projectId: PROJECT_ID,
    projectTitle: 'P2.4 validation story',
    documentId,
    documentTitle: CONTEXT.documents.find(document => document.id === documentId)?.title ?? documentId,
    locale: 'en-US',
    documentText: 'Ana opens the archive and studies the testament.',
    selectedText: null,
    linkedEventId,
    execution,
  });
}

function validationCase(id: string, ruleIds: readonly string[], labels: StoryValidationCase['labels']): StoryValidationCase {
  return { id, labels, findings: ruleIds.map(ruleId => ({ ruleId })) };
}

function label(ruleId: string, expectation: StoryValidationExpectation) {
  return { ruleId, expectation, rationale: `Predeclared P2.4 truth label for ${ruleId}.` } as const;
}

function ruleOccurrences(value: string, ruleId: string): number {
  return value.split(ruleId).length - 1;
}

function snapshot(input: {
  events?: TimelineEvent[];
  states?: ContinuityState[];
  participations?: TimelineParticipation[];
  contracts?: StoryCanonContract[];
  plotThreads?: StoryThread[];
  plotBeats?: StoryBeat[];
} = {}): StoryCompilerSnapshot {
  return {
    continuity: CONTEXT,
    timelineEvents: input.events ?? EVENTS,
    timelineStates: input.states ?? [],
    timelineParticipations: input.participations ?? [],
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: {
      continuity: true, timeline: true, revision: false,
      knowledge: true, aliases: true, pov: true,
      canon: true, causal: true, plot: true, promises: true,
    },
    sourceWarning: null,
    projectDna: { ...EMPTY_PROJECT_DNA, pov: 'THIRD_LIMITED' },
    canonContracts: input.contracts ?? [],
    plotThreads: input.plotThreads ?? [],
    plotBeats: input.plotBeats ?? [],
  };
}

function event(id: string, sortValue: number, documentId: string, metadata: Record<string, unknown> = {}): TimelineEvent {
  return {
    id, projectId: PROJECT_ID, title: id, description: null, displayDate: null, sortValue,
    durationValue: null, durationUnit: null, importance: 'NORMAL', locationEntityId: null,
    documentId, metadata, createdAt: new Date(sortValue), updatedAt: new Date(sortValue),
  };
}

function state(
  id: string,
  subjectEntityId: string,
  propertyKey: ContinuityState['propertyKey'],
  startsAtEventId: string,
  endsAtEventId: string | null,
  valueEntityId: string | null,
  valueData: Record<string, unknown> | null = null,
): ContinuityState {
  return {
    id, projectId: PROJECT_ID, subjectEntityId, subjectName: subjectEntityId,
    propertyKey, valueEntityId, valueEntityName: valueEntityId,
    valueData, startsAtEventId, endsAtEventId, notes: null,
    createdAt: new Date(0), updatedAt: new Date(0),
  };
}

function participation(
  eventId: string,
  entityId: string,
  role: string,
  metadata: Record<string, unknown> = {},
): TimelineParticipation {
  return { eventId, entityId, entityName: entityId, entityType: 'CHARACTER', role, metadata };
}

function contract(contractKey: string): StoryCanonContract {
  return {
    id: `${contractKey}-v1`, projectId: PROJECT_ID, contractKey, version: 1,
    title: contractKey, description: 'Explicit validation contract', condition: {}, constraint: {},
    severity: 'WARNING', scope: {}, activeFromEventId: null, activeUntilEventId: null,
    exceptions: [], enabled: true, supersedesId: null,
    createdAt: new Date(0), updatedAt: new Date(0),
  };
}

function thread(id: string): StoryThread {
  return {
    id, projectId: PROJECT_ID, title: id, threadType: 'MAIN_PLOT', description: null,
    status: 'ACTIVE', colorToken: null, position: 0, metadata: {},
    createdAt: new Date(0), updatedAt: new Date(0),
  };
}

function beat(
  id: string,
  storyThreadId: string,
  beatType: StoryBeat['beatType'],
  documentId: string,
  overrides: Partial<StoryBeat> = {},
): StoryBeat {
  return {
    id, projectId: PROJECT_ID, storyThreadId, documentId, timelineEventId: null,
    causedByBeatId: null, causalRelation: 'CAUSES', beatType, description: id,
    position: Number(documentId.replace(/\D/gu, '')) || 0, metadata: {},
    createdAt: new Date(0), updatedAt: new Date(0), ...overrides,
  };
}

function documentRow(
  id: string,
  documentType: string,
  parentId: string | null,
  metadata: Record<string, unknown>,
  participants: readonly Record<string, unknown>[],
) {
  return {
    id, projectId: PROJECT_ID, parentId, documentType, title: id, status: 'DRAFT',
    version: 1, updatedAt: NOW, position: parentId ? 1 : 0, metadata, participants,
  };
}
