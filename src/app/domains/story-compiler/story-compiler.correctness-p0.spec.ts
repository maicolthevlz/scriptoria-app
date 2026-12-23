import { describe, expect, it } from 'vitest';

import { ContinuityContext } from '../continuity/continuity.models';
import { compileStoryFoundation } from './story-compiler.engine';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';

const NOW = '2026-09-21T12:00:00.000Z';

describe('Story Compiler correctness P0', () => {
  it('unions explicit dirty nodes with fingerprint inference and matches a full build', () => {
    const initial = contextWithAliases(['Vigia'], ['Custodio']);
    const first = compile(initial);
    const changed = contextWithAliases(['Vigia'], ['vigia']);
    const incremental = compileStoryFoundation({
      projectId: 'p1',
      context: changed,
      snapshot: snapshot(changed),
      previousManifest: first.manifest,
      previousFindings: first.findings,
      dirtyNodes: [{ kind: 'DOCUMENT', id: 'chapter', documentId: 'chapter', projectId: 'p1' }],
      now: NOW,
    });
    const full = compile(changed);

    expect(incremental.plan.dirtyNodes.map(node => node.kind)).toEqual(
      expect.arrayContaining(['DOCUMENT', 'ENTITY']),
    );
    expect(incremental.manifest.executedRuleIds).toContain('ALIAS_AMBIGUOUS_COLLISION_001');
    expect(currentFingerprints(incremental)).toEqual(currentFingerprints(full));
  });

  it('carries 1001 real findings through a partial build without resolving by absence', () => {
    const aliases = Array.from({ length: 1_001 }, (_, index) => `Identidad ${index}`);
    const initial = contextWithAliases(aliases, aliases);
    const first = compile(initial);
    const aliasFindings = first.findings.filter(
      finding => finding.ruleId === 'ALIAS_AMBIGUOUS_COLLISION_001',
    );
    expect(aliasFindings).toHaveLength(1_001);

    const acceptedFingerprint = aliasFindings[1_000]!.fingerprint;
    const previous = first.findings.map(finding =>
      finding.fingerprint === acceptedFingerprint
        ? { ...finding, status: 'ACCEPTED' as const }
        : finding);
    const changed: ContinuityContext = {
      ...initial,
      documents: initial.documents.map(document => ({ ...document, version: 2 })),
    };
    const incremental = compileStoryFoundation({
      projectId: 'p1',
      context: changed,
      snapshot: snapshot(changed),
      previousManifest: first.manifest,
      previousFindings: previous,
      dirtyNodes: [{ kind: 'DOCUMENT', id: 'chapter', documentId: 'chapter', projectId: 'p1' }],
      now: '2026-09-21T12:01:00.000Z',
    });

    expect(incremental.findings.filter(
      finding => finding.ruleId === 'ALIAS_AMBIGUOUS_COLLISION_001',
    )).toHaveLength(1_001);
    expect(incremental.resolvedFindings).toEqual([]);
    expect(incremental.findings.find(
      finding => finding.fingerprint === acceptedFingerprint,
    )?.status).toBe('ACCEPTED');
  });

  it('produces the same findings when timeline, states and participations are permuted', () => {
    const context = contextWithAliases(['Vigia'], ['vigia']);
    const base = snapshot(context);
    const event = (id: string, sortValue: number) => ({
      id, projectId: 'p1', title: id, description: null, displayDate: null,
      sortValue, durationValue: null, durationUnit: null, importance: 'NORMAL' as const,
      locationEntityId: null, documentId: 'chapter', metadata: {},
      createdAt: new Date(id === 'a' ? 99 : 1), updatedAt: new Date(0),
    });
    const state = (id: string, status: 'KNOWS' | 'DOES_NOT_KNOW') => ({
      id, projectId: 'p1', subjectEntityId: 'one', subjectName: 'Uno',
      propertyKey: 'KNOWLEDGE' as const, valueEntityId: null, valueEntityName: null,
      valueData: { fact: 'La puerta existe', factId: 'fact-door', epistemicStatus: status },
      startsAtEventId: 'a', endsAtEventId: null, notes: null,
      createdAt: new Date(0), updatedAt: new Date(0),
    });
    const participation = {
      eventId: 'b', entityId: 'one', entityName: 'Uno', entityType: 'CHARACTER',
      role: 'USES_KNOWLEDGE', metadata: { knowledgeFactId: 'fact-door' },
    };
    const ordered: StoryCompilerSnapshot = {
      ...base,
      timelineEvents: [event('a', 1), event('b', 1), event('c', 2)],
      timelineStates: [state('knows', 'KNOWS'), state('unknown', 'DOES_NOT_KNOW')],
      timelineParticipations: [participation],
      plotThreads: [{
        id: 'thread', projectId: 'p1', title: 'Hilo', threadType: 'MAIN_PLOT',
        description: null, status: 'PLANNED', colorToken: null, position: 0,
        metadata: {}, createdAt: new Date(0), updatedAt: new Date(0),
      }],
      plotBeats: [
        {
          id: 'cause', projectId: 'p1', storyThreadId: 'thread', documentId: 'chapter',
          timelineEventId: 'a', causedByBeatId: null, causalRelation: 'CAUSES',
          beatType: 'CAUSE', description: 'Causa', position: 0, metadata: {},
          createdAt: new Date(0), updatedAt: new Date(0),
        },
        {
          id: 'effect', projectId: 'p1', storyThreadId: 'thread', documentId: 'chapter',
          timelineEventId: 'c', causedByBeatId: 'cause', causalRelation: 'CAUSES',
          beatType: 'EFFECT', description: 'Efecto', position: 1, metadata: {},
          createdAt: new Date(0), updatedAt: new Date(0),
        },
      ],
    };
    const permuted: StoryCompilerSnapshot = {
      ...ordered,
      timelineEvents: [...ordered.timelineEvents].reverse(),
      timelineStates: [...ordered.timelineStates].reverse(),
      timelineParticipations: [...ordered.timelineParticipations].reverse(),
      plotThreads: [...(ordered.plotThreads ?? [])].reverse(),
      plotBeats: [...(ordered.plotBeats ?? [])].reverse(),
      continuity: {
        ...ordered.continuity,
        entities: [...ordered.continuity.entities].reverse(),
      },
    };

    expect(currentFingerprints(compileSnapshot(ordered)))
      .toEqual(currentFingerprints(compileSnapshot(permuted)));
  });
});

function contextWithAliases(
  firstAliases: readonly string[],
  secondAliases: readonly string[],
): ContinuityContext {
  return {
    documents: [{ id: 'chapter', title: 'Capitulo', order: 1, wordCount: 100, version: 1 }],
    entities: [
      { id: 'one', name: 'Uno', aliases: [...firstAliases], typeKey: 'CHARACTER', enumeratedFields: [] },
      { id: 'two', name: 'Dos', aliases: [...secondAliases], typeKey: 'CHARACTER', enumeratedFields: [] },
    ],
    mentions: [],
    events: [],
    threads: [],
  };
}

function snapshot(context: ContinuityContext): StoryCompilerSnapshot {
  return {
    continuity: context,
    timelineEvents: [],
    timelineStates: [],
    timelineParticipations: [],
    narrativeFindings: [],
    reviewedDocumentIds: [],
    coverage: {
      continuity: true,
      timeline: true,
      revision: true,
      knowledge: true,
      aliases: true,
      pov: true,
      canon: true,
      causal: true,
      plot: true,
      promises: true,
    },
    sourceWarning: null,
    plotThreads: [],
    plotBeats: [],
    canonContracts: [],
  };
}

function compile(context: ContinuityContext) {
  return compileSnapshot(snapshot(context));
}

function compileSnapshot(value: StoryCompilerSnapshot) {
  return compileStoryFoundation({
    projectId: 'p1',
    context: value.continuity,
    snapshot: value,
    now: NOW,
  });
}

function currentFingerprints(build: ReturnType<typeof compileStoryFoundation>): string[] {
  return build.findings.map(finding => finding.fingerprint).sort();
}
