import type { StoryCompilerExecution } from '../story-compiler/story-compiler.service';
import { buildStoryKnowledgeGraph } from '../story-compiler/story-knowledge';
import { buildStoryWorldStateCheckpoints } from '../story-compiler/story-world-state';
import { buildStoryIntelligenceGraph } from '../story-compiler/story-intelligence';
import { stableHash } from '../story-compiler/story-fingerprint';
import type { StoryNarrativeUnit, StoryNarrativeUnitCoverage } from '../story-compiler/story-narrative-units';
import { deriveStoryCompilerCoverage, projectStoryFinding } from '../findings/unified-findings';
import type { FindingAnalysisMethod, FindingCoverageState, FindingDataBasis, UnifiedFindingOrigin } from '../findings/unified-findings.models';
import { timelineNarrativeMode } from '../timeline/timeline.models';
import { storyTimeIndex } from '../timeline/temporal-semantics';
import { assistantMemoryFingerprintMatches, type AssistantMemory } from './assistant-memory.models';
import { scopeKnowledgeForScene } from './knowledge-boundaries';
import type { ContextualPin, SceneMemory } from '../project-context/project-context.models';

export type NarrativeContextProfile =
  | 'CONTINUATION'
  | 'REVISION'
  | 'IDEATION'
  | 'SUMMARY'
  | 'NAMING'
  | 'UNBLOCK';

export type ContextPriority = 'P0' | 'P1' | 'P2' | 'P3';

export interface NarrativeContextItem<T = unknown> {
  readonly key: string;
  readonly priority: ContextPriority;
  readonly value: T;
  readonly source: 'EDITOR' | 'STORY_COMPILER' | 'USER';
  readonly confidence?: number;
}

export interface NarrativeContext {
  readonly version: '1.1';
  readonly profile: NarrativeContextProfile;
  readonly project: { readonly id: string; readonly title: string };
  readonly document: {
    readonly id: string;
    readonly title: string;
    readonly locale: string;
    /** Text hash only; the manuscript itself is never persisted as provenance. */
    readonly sourceFingerprint: string;
    readonly sourceVersion: number | null;
    readonly sourceUpdatedAt: string | null;
    readonly order: number | null;
  };
  readonly focus: {
    readonly selectedText: string | null;
    readonly excerpt: string;
    readonly selectionRange: { readonly from: number; readonly to: number } | null;
  };
  readonly freshness: {
    /** Changes for prose OR compiler-backed story data, independently of document revision. */
    readonly sourceFingerprint: string;
    readonly compilerVersion: string | null;
    readonly compilerSnapshotFingerprint: string | null;
  };
  readonly narrative: NarrativeSceneContext;
  /** Scene-local author memory and pins are distinct from persistent AI memory. */
  readonly editorContext: NarrativeEditorContext;
  readonly story: {
    readonly entities: readonly NarrativeEntityContext[];
    readonly chapters: readonly {
      readonly id: string;
      readonly title: string;
      readonly order: number;
      readonly sourceVersion: number | null;
      readonly sourceUpdatedAt: string | null;
    }[];
    readonly timeline: readonly NarrativeTimelineContext[];
    readonly worldState: readonly NarrativeWorldStateContext[];
    readonly knowledge: NarrativeKnowledgeContext | null;
    readonly canon: readonly NarrativeCanonContext[];
    readonly plotThreads: readonly NarrativePlotThreadContext[];
    readonly findings: readonly NarrativeFindingContext[];
    readonly findingCoverage?: {
      readonly state: FindingCoverageState;
      readonly analyzedAt: string | null;
      readonly coveredRules: readonly string[];
      readonly partiallyCoveredRules: readonly string[];
      readonly limitations: readonly string[];
    } | null;
    readonly memories: readonly NarrativeMemoryContext[];
    readonly relationships: readonly NarrativeRelationshipContext[];
    readonly intelligence: NarrativeStoryIntelligenceContext;
    readonly sourceUnits: readonly StoryNarrativeUnit[];
    readonly sourceUnitCoverage: StoryNarrativeUnitCoverage | null;
  };
  readonly unknowns: readonly string[];
  readonly provenance: readonly string[];
  readonly fingerprint: string;
}

export interface NarrativeEntityContext {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly aliases: readonly string[];
  /** Reading-order provenance used to withhold entities introduced downstream. */
  readonly firstMentionOrder: number | null;
  readonly mentionedInCurrentExcerpt: boolean;
}

export interface NarrativeTimelineContext {
  readonly id: string;
  readonly title: string;
  readonly documentId: string | null;
  readonly sortValue: number | null;
  readonly storyOrder: number | null;
  readonly mode: string;
}

export interface NarrativeWorldStateContext {
  readonly eventId: string;
  readonly order: number;
  readonly activeStateIds: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  readonly states: readonly NarrativeActiveStateContext[];
}

export interface NarrativeActiveStateContext {
  readonly id: string;
  readonly subjectEntityId: string;
  readonly subjectName: string;
  readonly property: string;
  readonly valueEntityId: string | null;
  readonly valueEntityName: string | null;
  readonly value: Readonly<Record<string, unknown>> | null;
}

export interface NarrativeSceneContext {
  readonly currentEventId: string | null;
  readonly narrativeMode: string;
  readonly narrativeDate: string | null;
  readonly sortValue: number | null;
  readonly storyOrder: number | null;
  readonly locationEntityId: string | null;
  readonly presentEntityIds: readonly string[];
  readonly pov: string;
  readonly povEntityId: string | null;
  readonly tense: string;
  readonly genre: string;
  readonly tone: readonly string[];
  readonly styleNotes: readonly string[];
}

export interface NarrativeRelationshipContext extends NarrativeActiveStateContext {
  readonly property: 'RELATIONSHIP';
}

export interface NarrativeStoryIntelligenceContext {
  readonly causalEdges: readonly { readonly sourceBeatId: string; readonly targetBeatId: string; readonly relation: string; readonly threadId: string }[];
  readonly setups: readonly { readonly beatId: string; readonly threadId: string; readonly status: string; readonly payoffBeatId: string | null }[];
  readonly promises: readonly { readonly beatId: string; readonly threadId: string; readonly status: string; readonly deadlineEventId: string | null; readonly fulfilledByBeatId: string | null }[];
}

export interface NarrativeKnowledgeContext {
  readonly facts: readonly { readonly id: string; readonly label: string; readonly kind: string; readonly truthStatus: string }[];
  readonly assertions: readonly { readonly characterId: string; readonly factId: string; readonly status: string; readonly sourceEventId: string | null }[];
  readonly aliases: readonly { readonly entityId: string; readonly canonicalName: string; readonly aliases: readonly string[] }[];
}

export interface NarrativeCanonContext {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly severity: string;
  readonly contractKey: string;
  readonly version: number;
  readonly activeFromEventId: string | null;
  readonly activeUntilEventId: string | null;
  readonly activeFromOrder: number | null;
  readonly activeUntilOrder: number | null;
  readonly enabled: boolean;
}

export interface NarrativePlotThreadContext {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly type: string;
}

export interface NarrativeFindingContext {
  readonly id: string;
  readonly category: string;
  readonly severity: string;
  readonly title: string;
  readonly message: string;
  readonly chapterId: string | null;
  readonly entities: readonly string[];
  /** Optional to remain compatible with old serialized contexts. */
  readonly origin?: UnifiedFindingOrigin;
  readonly ruleId?: string | null;
  readonly ruleVersion?: string | null;
  readonly analysisMethod?: FindingAnalysisMethod;
  readonly dataBasis?: FindingDataBasis;
  readonly authorDecision?: string | null;
  readonly freshness?: 'CURRENT' | 'MODIFIED' | 'DELETED' | 'UNAVAILABLE' | 'UNKNOWN';
  readonly lastValidatedAt?: string | null;
  readonly evidence?: readonly {
    readonly kind: string;
    readonly label: string;
    readonly documentId: string | null;
    readonly unitId: string | null;
    readonly eventId: string | null;
    readonly entityId: string | null;
    readonly excerptHash: string | null;
  }[];
}

export interface NarrativeMemoryContext {
  readonly id: string;
  readonly kind: string;
  readonly key: string;
  readonly summary: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly confidence: number;
  readonly provenance: {
    readonly authority: 'WRITER_ACCEPTED' | 'STRUCTURED_STORY_DATA' | 'AI_PROPOSAL' | 'UNVERIFIED';
    readonly sourceStatus: 'CURRENT' | 'UNKNOWN';
    readonly sourceDocumentId: string | null;
    readonly sourceEventId: string | null;
    readonly sourceFingerprint: string | null;
    readonly sourceVersion: number | null;
    readonly sourceUpdatedAt: string | null;
    readonly storyOrder: number | null;
    readonly temporalScope: 'PRIOR_NARRATIVE_TIME' | 'CURRENT_EVENT' | 'LATER_NARRATIVE_TIME' | 'PRIOR_READING_ORDER' | 'LATER_READING_ORDER' | 'CURRENT_DOCUMENT' | 'UNKNOWN';
  };
}

export interface NarrativeEditorContext {
  readonly temporalAnchor: 'LINKED_EVENT' | 'UNKNOWN' | 'UNAVAILABLE';
  readonly sceneMemory: {
    readonly objective: string;
    readonly pov: string | null;
    readonly location: string | null;
    readonly characters: readonly string[];
    readonly previousScene: { readonly id: string; readonly title: string; readonly summary: string; readonly updatedAt: string | null } | null;
    readonly notes: readonly string[];
    readonly openRevisionMarks: number;
    readonly provenance: 'WRITER_AUTHORED_SCENE_MEMORY';
  } | null;
  readonly pins: readonly {
    readonly id: string;
    readonly kind: string;
    readonly refId: string;
    readonly label: string;
    readonly note: string;
    readonly sourceStatus: 'CURRENT' | 'DELETED' | 'UNAVAILABLE';
    readonly temporalScope: 'PRIOR_NARRATIVE_TIME' | 'CURRENT_EVENT' | 'LATER_NARRATIVE_TIME' | 'PRIOR_READING_ORDER' | 'CURRENT_DOCUMENT' | 'LATER' | 'UNKNOWN';
    readonly provenance: 'WRITER_PIN';
  }[];
  readonly omittedFuturePins: number;
  readonly memorySources: {
    readonly modified: number;
    readonly deleted: number;
    readonly unavailable: number;
    readonly later: number;
    readonly unverified: number;
  };
  readonly coverage: 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';
}

export interface NarrativeMemorySourceCounts {
  readonly MODIFIED: number;
  readonly DELETED: number;
  readonly UNAVAILABLE: number;
  readonly LATER: number;
  readonly UNVERIFIED: number;
}

export interface NarrativeContextInput {
  readonly profile: NarrativeContextProfile;
  readonly projectId: string;
  readonly projectTitle: string;
  readonly documentId: string;
  readonly documentTitle: string;
  readonly locale: string;
  readonly documentText: string;
  readonly selectedText: string | null;
  readonly selectionRange?: { readonly from: number; readonly to: number } | null;
  readonly documentVersion?: number | null;
  readonly documentUpdatedAt?: string | null;
  readonly linkedEventId?: string | null;
  readonly execution?: StoryCompilerExecution | null;
  readonly memories?: readonly AssistantMemory[];
  readonly sceneMemory?: SceneMemory | null;
  readonly contextualPins?: readonly ContextualPin[];
  readonly sceneMemoryUnavailable?: boolean;
  readonly contextualPinsUnavailable?: boolean;
  readonly memorySourceStatus?: NarrativeMemorySourceCounts;
  readonly memorySourcesUnavailable?: boolean;
}

export const CONTEXT_LIMITS = {
  excerptChars: 12_000,
  selectedChars: 4_000,
  entities: 80,
  timeline: 80,
  worldState: 40,
  findings: 30,
  threads: 30,
  canon: 30,
  memories: 12,
} as const;

/** Builds a bounded, hashable context. Prose is limited to the active excerpt;
 * compiler data is structured and never contains the manuscript body. */
export function buildNarrativeContext(input: NarrativeContextInput): NarrativeContext {
  const execution = input.execution ?? null;
  const snapshot = execution?.snapshot;
  const continuity = snapshot?.continuity;
  const focusedText = `${input.selectedText ?? ''} ${input.documentText.slice(-4_000)}`;
  const chapterOrderById = new Map((continuity?.documents ?? []).map(document => [document.id, document.order]));
  const firstMentionOrderByEntity = new Map<string, number>();
  for (const mention of continuity?.mentions ?? []) {
    const order = chapterOrderById.get(mention.documentId);
    if (order === undefined) continue;
    const previous = firstMentionOrderByEntity.get(mention.entityId);
    if (previous === undefined || order < previous) firstMentionOrderByEntity.set(mention.entityId, order);
  }
  const sourceDocument = continuity?.documents.find(document => document.id === input.documentId);
  const eligibleEntities = (continuity?.entities ?? []).filter(entity => {
    const firstMentionOrder = firstMentionOrderByEntity.get(entity.id);
    return entityMentionScore(entity, focusedText.toLocaleLowerCase('es')) > 0
      || (firstMentionOrder !== undefined && sourceDocument !== undefined && firstMentionOrder <= sourceDocument.order);
  });
  const entities = prioritizeReferencedEntities(eligibleEntities, focusedText).slice(0, CONTEXT_LIMITS.entities).map(entity => ({
    id: entity.id,
    name: entity.name,
    type: entity.typeKey,
    aliases: (entity.aliases ?? []).slice(0, 8),
    firstMentionOrder: firstMentionOrderByEntity.get(entity.id) ?? null,
    mentionedInCurrentExcerpt: entityMentionScore(entity, focusedText.toLocaleLowerCase('es')) > 0,
  }));
  const currentEvent = resolveCurrentSceneEvent(snapshot?.timelineEvents ?? [], input.documentId, input.linkedEventId ?? null);
  const timelinePositions = storyTimeIndex(snapshot?.timelineEvents ?? []);
  const currentStoryOrder = currentEvent ? timelinePositions.get(currentEvent.id) ?? null : null;
  // Creative profiles may propose new possibilities, not access later facts.
  const futureSensitive = true;
  const allSourceUnits = snapshot?.narrativeUnits ?? [];
  const sourceDocumentUnits = allSourceUnits.filter(unit => unit.sourceDocumentId === input.documentId);
  const currentDocumentKinds = new Set(sourceDocumentUnits.map(unit => unit.kind));
  const childKinds = currentDocumentKinds.has('PAGE')
    ? new Set(['PANEL'])
    : currentDocumentKinds.has('CHAPTER') || currentDocumentKinds.has('ACT')
      ? new Set(['SCENE'])
      : new Set<string>();
  const currentChildren = childKinds.size
    ? allSourceUnits.filter(unit => unit.parentDocumentId === input.documentId && childKinds.has(unit.kind))
    : [];
  const parentDocumentId = sourceDocumentUnits[0]?.parentDocumentId ?? null;
  const sourceParentUnit = parentDocumentId
    ? allSourceUnits.filter(unit => unit.sourceDocumentId === parentDocumentId && unit.sourceUnitId === null)
    : [];
  const allUnitCandidates = [...sourceDocumentUnits, ...currentChildren, ...sourceParentUnit]
    .filter((unit, index, all) => all.findIndex(candidate => candidate.id === unit.id) === index);
  const omittedSourceUnits = allUnitCandidates.length > 20;
  const unitCandidates = allUnitCandidates.slice(0, 20);
  let withheldFutureSourceUnits = false;
  const temporallyScopedUnits = unitCandidates.flatMap(unit => {
    if (!futureSensitive || !unit.temporalReferences.length) return [unit];
    const eligibleReferences = unit.temporalReferences.filter(reference => {
      const eventOrder = timelinePositions.get(reference.eventId);
      return currentStoryOrder !== null
        ? eventOrder !== undefined && eventOrder <= currentStoryOrder
        : reference.eventId === currentEvent?.id;
    });
    if (!eligibleReferences.length) {
      withheldFutureSourceUnits = true;
      return [];
    }
    return [{ ...unit, temporalReferences: eligibleReferences }];
  });
  let sourceUnitTextBudget = 6_000;
  let omittedSourceText = false;
  const sourceUnits = temporallyScopedUnits.map(unit => ({
    ...unit,
    content: unit.content.flatMap(part => {
      if (part.text.length > sourceUnitTextBudget) {
        omittedSourceText = true;
        return [];
      }
      sourceUnitTextBudget -= part.text.length;
      return [part];
    }),
  }));
  const documentSourceVersion = input.documentVersion ?? sourceDocument?.version ?? null;
  const documentSourceUpdatedAt = input.documentUpdatedAt ?? sourceDocument?.updatedAt ?? null;
  const documentSourceFingerprint = stableHash(input.documentText);
  const compilerVersion = execution?.build.manifest?.storyCompilerVersion ?? null;
  const compilerSnapshotFingerprint = execution?.build.manifest?.snapshotFingerprint ?? null;
  const sourceFingerprint = stableHash({
    projectId: input.projectId,
    documentId: input.documentId,
    documentSourceFingerprint,
    documentSourceVersion,
    documentSourceUpdatedAt,
    compilerVersion,
    compilerSnapshotFingerprint,
    // Legacy/ephemeral builds can omit a manifest. Hash the structured snapshot
    // in memory so entity/canon changes still invalidate the context contract.
    snapshot: execution && !compilerSnapshotFingerprint ? execution.snapshot : null,
  });
  const chapters = (continuity?.documents ?? []).slice(0, 80).map(document => ({
    id: document.id,
    title: document.title,
    order: document.order,
    sourceVersion: document.version ?? null,
    sourceUpdatedAt: document.updatedAt ?? null,
  }));
  const referencedEntityIds = new Set(entities
    .filter(entity => entityMentionScore(entity, focusedText.toLocaleLowerCase('es')) > 0)
    .map(entity => entity.id));
  const timeline = prioritizeTimelineEvents(
    snapshot?.timelineEvents ?? [],
    snapshot?.timelineParticipations ?? [],
    input.documentId,
    currentEvent?.sortValue ?? null,
    referencedEntityIds,
  ).slice(0, CONTEXT_LIMITS.timeline).map(event => ({
    id: event.id,
    title: event.title,
    documentId: event.documentId,
    sortValue: event.sortValue,
    storyOrder: timelinePositions.get(event.id) ?? null,
    mode: timelineNarrativeMode(event),
  }));
  const checkpoints = snapshot ? buildStoryWorldStateCheckpoints(snapshot.timelineEvents, snapshot.timelineStates) : [];
  const currentCheckpoint = currentEvent ? checkpoints.find(checkpoint => checkpoint.eventId === currentEvent.id) ?? null : null;
  const activeStateIdSet = new Set(currentCheckpoint
    ? Object.values(currentCheckpoint.activeStateIds)
        .flatMap(properties => Object.values(properties).flat())
    : []);
  const activeStates: NarrativeActiveStateContext[] = (snapshot?.timelineStates ?? [])
    .filter(state => activeStateIdSet.has(state.id) && state.propertyKey !== 'KNOWLEDGE')
    .map(state => ({
      id: state.id,
      subjectEntityId: state.subjectEntityId,
      subjectName: state.subjectName,
      property: state.propertyKey,
      valueEntityId: state.valueEntityId,
      valueEntityName: state.valueEntityName,
      value: state.valueData,
    }));
  const worldState: NarrativeWorldStateContext[] = currentCheckpoint ? [{
    eventId: currentCheckpoint.eventId,
    order: currentCheckpoint.order,
    activeStateIds: currentCheckpoint.activeStateIds,
    states: activeStates,
  }] : [];
  const relationships = activeStates
    .filter((state): state is NarrativeRelationshipContext => state.property === 'RELATIONSHIP')
    .slice(0, 40);
  const graph = snapshot ? buildStoryKnowledgeGraph(snapshot) : null;
  const perspectiveIds = [...new Set(graph?.perspectives.find(perspective => perspective.documentId === input.documentId)?.entityIds ?? [])];
  const declaredPov = typeof currentEvent?.metadata['povEntityId'] === 'string'
    ? currentEvent.metadata['povEntityId']
    : perspectiveIds.length > 1 ? null : perspectiveIds[0] ?? snapshot?.projectDna?.povEntityId ?? null;
  const povEntityId = declaredPov && continuity?.entities.some(entity => entity.id === declaredPov) ? declaredPov : null;
  // The compiler graph remains project-wide. Its identity dictionary must not
  // bypass the entity scope or let future rows consume the alias output cap.
  const visibleEntityIds = new Set(entities.map(entity => entity.id));
  const knowledge = graph ? scopeKnowledgeForScene({ ...graph,
    aliases: graph.aliases.filter(identity => visibleEntityIds.has(identity.entityId)),
  }, snapshot?.timelineEvents ?? [], currentEvent?.id ?? null, povEntityId) : null;
  const scopedEntities = entities.map(entity => ({ ...entity,
    aliases: knowledge ? knowledge.aliases.find(identity => identity.entityId === entity.id)?.aliases ?? [] : entity.aliases,
  }));
  const canon = (snapshot?.canonContracts ?? []).slice(0, CONTEXT_LIMITS.canon).map(contract => ({
    id: contract.id,
    title: contract.title,
    description: contract.description,
    severity: contract.severity,
    contractKey: contract.contractKey,
    version: contract.version,
    activeFromEventId: contract.activeFromEventId,
    activeUntilEventId: contract.activeUntilEventId,
    activeFromOrder: contract.activeFromEventId ? timelinePositions.get(contract.activeFromEventId) ?? null : null,
    activeUntilOrder: contract.activeUntilEventId ? timelinePositions.get(contract.activeUntilEventId) ?? null : null,
    enabled: contract.enabled,
  }));
  const plotThreads = (snapshot?.plotThreads ?? []).slice(0, CONTEXT_LIMITS.threads).map(thread => ({
    id: thread.id,
    title: thread.title,
    status: thread.status,
    type: thread.threadType,
  }));
  const intelligenceGraph = snapshot ? buildStoryIntelligenceGraph(snapshot) : null;
  const intelligence: NarrativeStoryIntelligenceContext = {
    causalEdges: (intelligenceGraph?.causalEdges ?? []).slice(0, 40).map(edge => ({
      sourceBeatId: edge.sourceBeatId, targetBeatId: edge.targetBeatId, relation: edge.relation, threadId: edge.threadId,
    })),
    setups: (intelligenceGraph?.setups ?? []).slice(0, 30).map(setup => ({
      beatId: setup.beatId, threadId: setup.threadId, status: setup.status, payoffBeatId: setup.payoffBeatId,
    })),
    promises: (intelligenceGraph?.promises ?? []).slice(0, 30).map(promise => ({
      beatId: promise.beatId, threadId: promise.threadId, status: promise.status,
      deadlineEventId: promise.deadlineEventId, fulfilledByBeatId: promise.fulfilledByBeatId,
    })),
  };
  const findings = (execution?.build.findings ?? [])
    .filter(finding => finding.status === 'ACTIVE')
    .slice(0, CONTEXT_LIMITS.findings)
    .map(finding => {
      const projected = projectStoryFinding(finding, {
        currentDocumentVersions: new Map((execution?.snapshot?.continuity?.documents ?? []).flatMap(document =>
          typeof document.version === 'number' ? [[document.id, document.version] as const] : [])),
        narrativeUnits: execution?.snapshot?.narrativeUnits,
        validatedAt: execution?.build?.manifest?.builtAt ?? null,
      });
      return {
        id: projected.id,
        category: finding.category,
        severity: finding.severity,
        title: finding.title,
        message: finding.message,
        chapterId: finding.chapterId,
        entities: finding.entities.slice(0, 8),
        origin: projected.origins[0],
        ruleId: projected.ruleId,
        ruleVersion: projected.ruleVersion,
        analysisMethod: projected.uncertainty.method,
        dataBasis: projected.uncertainty.dataBasis,
        authorDecision: projected.authorDecision,
        freshness: projected.freshness,
        lastValidatedAt: projected.lastValidatedAt,
        evidence: projected.evidence.slice(0, 4).map(item => ({
          kind: item.kind,
          label: item.label,
          documentId: item.documentId,
          unitId: item.unitId,
          eventId: item.eventId,
          entityId: item.entityId,
          excerptHash: item.excerptHash,
        })),
      } satisfies NarrativeFindingContext;
    });
  const compilerCoverage = execution?.build?.summary && execution?.build?.manifest ? deriveStoryCompilerCoverage({
    projectId: input.projectId,
    state: execution.build.summary.coverage,
    findingCount: execution.build.findings.length,
    analyzedAt: execution.build.manifest.builtAt,
    snapshotFingerprint: execution.build.manifest.snapshotFingerprint,
    coveredRuleIds: execution.build.manifest.coveredRuleIds,
    partiallyCoveredRuleIds: execution.build.manifest.partiallyCoveredRuleIds,
    sourceWarning: execution.persistenceWarning,
  }) : null;
  const findingCoverage: NarrativeContext['story']['findingCoverage'] = compilerCoverage ? {
    state: compilerCoverage.state,
    analyzedAt: compilerCoverage.analyzedAt,
    coveredRules: compilerCoverage.coveredUnits,
    partiallyCoveredRules: compilerCoverage.uncoveredUnits,
    limitations: compilerCoverage.limitations,
  } : {
    state: 'NOT_ANALYZED',
    analyzedAt: null,
    coveredRules: [],
    partiallyCoveredRules: [],
    limitations: ['No hay un build vigente disponible para este contexto.'],
  };
  const memorySourceStatus = {
    MODIFIED: input.memorySourceStatus?.MODIFIED ?? 0,
    DELETED: input.memorySourceStatus?.DELETED ?? 0,
    UNAVAILABLE: input.memorySourceStatus?.UNAVAILABLE ?? 0,
    LATER: input.memorySourceStatus?.LATER ?? 0,
    UNVERIFIED: input.memorySourceStatus?.UNVERIFIED ?? 0,
  };
  const seenMemories = new Set<string>();
  const verifiedMemories: AssistantMemory[] = [];
  for (const memory of input.memories ?? []) {
    const key = `${memory.kind}:${memory.memoryKey}`;
    if (memory.status !== 'ACTIVE' || seenMemories.has(key)) continue;
    seenMemories.add(key);
    const status = verifyMemorySource(
      memory, input, snapshot, documentSourceFingerprint,
      execution?.build.manifest?.snapshotFingerprint ?? null,
    );
    if (status === 'CURRENT' || status === 'UNVERIFIED') verifiedMemories.push(memory);
    else memorySourceStatus[status] += 1;
  }
  const memories = verifiedMemories.filter(assistantMemoryFingerprintMatches).slice(0, CONTEXT_LIMITS.memories).map(memory => {
    const sourceDocumentId = memory.sourceDocumentId;
    const sourceDocumentOrder = sourceDocumentId
      ? continuity?.documents.find(document => document.id === sourceDocumentId)?.order ?? null
      : null;
    const sourceEventId = typeof memory.structuredData['sourceEventId'] === 'string' ? memory.structuredData['sourceEventId'] : null;
    const sourceEventOrder = sourceEventId ? timelinePositions.get(sourceEventId) ?? null : null;
    const accepted = memory.structuredData['acceptedByWriter'] === true;
    const structured = memory.kind === 'COMPILER_STATE';
    const authority = structured ? 'STRUCTURED_STORY_DATA' as const
      : accepted ? 'WRITER_ACCEPTED' as const
        : memory.structuredData['generatedByAI'] === true ? 'AI_PROPOSAL' as const : 'UNVERIFIED' as const;
    return {
      id: memory.id,
      kind: memory.kind,
      key: memory.memoryKey,
      summary: memory.summary,
      data: memory.structuredData,
      confidence: memory.confidence,
      provenance: {
        authority,
      sourceStatus: (sourceDocumentId || structured) ? 'CURRENT' as const : 'UNKNOWN' as const,
        sourceDocumentId,
        sourceEventId,
        sourceFingerprint: typeof memory.structuredData['sourceFingerprint'] === 'string' ? memory.structuredData['sourceFingerprint'] : null,
        sourceVersion: typeof memory.structuredData['sourceVersion'] === 'number' ? memory.structuredData['sourceVersion'] : null,
        sourceUpdatedAt: typeof memory.structuredData['sourceUpdatedAt'] === 'string' ? memory.structuredData['sourceUpdatedAt'] : null,
        storyOrder: sourceDocumentOrder,
        temporalScope: sourceEventOrder !== null && currentStoryOrder !== null
          ? sourceEventOrder < currentStoryOrder ? 'PRIOR_NARRATIVE_TIME' as const
            : sourceEventOrder === currentStoryOrder ? 'CURRENT_EVENT' as const : 'LATER_NARRATIVE_TIME' as const
          : sourceDocumentOrder === null ? 'UNKNOWN' as const
            : sourceDocumentOrder < (sourceDocument?.order ?? Number.POSITIVE_INFINITY) ? 'PRIOR_READING_ORDER' as const
              : sourceDocumentOrder > (sourceDocument?.order ?? Number.NEGATIVE_INFINITY) ? 'LATER_READING_ORDER' as const
                : currentEvent ? 'UNKNOWN' as const : 'CURRENT_DOCUMENT' as const,
      },
    };
  });
  const pinCoverageComplete = Boolean(snapshot?.coverage.continuity || snapshot?.narrativeUnitCoverage?.complete);
  const uniquePinsByRef = new Map<string, ContextualPin>();
  for (const pin of input.contextualPins ?? []) {
    if (pin.scope !== 'SCENE' || pin.ownerId !== input.documentId) continue;
    const key = `${pin.ref.kind}:${pin.ref.id}`;
    const existing = uniquePinsByRef.get(key);
    if (!existing) uniquePinsByRef.set(key, pin);
    else if (pin.note.trim() && pin.note.trim() !== existing.note.trim()) {
      uniquePinsByRef.set(key, { ...existing, note: [existing.note.trim(), pin.note.trim()].filter(Boolean).join(' · ').slice(0, 240) });
    }
  }
  const pins = [...uniquePinsByRef.values()].slice(0, 8).map(pin => {
    let temporalScope: NarrativeEditorContext['pins'][number]['temporalScope'] = 'UNKNOWN';
    if (pin.ref.kind === 'TIMELINE_EVENT') {
      const pinStoryOrder = timelinePositions.get(pin.ref.id);
      if (pin.ref.id === currentEvent?.id) temporalScope = 'CURRENT_EVENT';
      else if (pinStoryOrder !== undefined && currentStoryOrder !== null) {
        temporalScope = pinStoryOrder > currentStoryOrder ? 'LATER_NARRATIVE_TIME'
          : pinStoryOrder < currentStoryOrder ? 'PRIOR_NARRATIVE_TIME' : 'CURRENT_EVENT';
      }
    } else if (pin.ref.kind === 'DOCUMENT') {
      const pinReadingOrder = continuity?.documents.find(document => document.id === pin.ref.id)?.order ?? null;
      const currentReadingOrder = sourceDocument?.order ?? null;
      if (pin.ref.id === input.documentId) temporalScope = 'CURRENT_DOCUMENT';
      else if (pinReadingOrder !== null && currentReadingOrder !== null) {
        temporalScope = pinReadingOrder > currentReadingOrder ? 'LATER' : 'PRIOR_READING_ORDER';
      }
    } else if (pin.ref.kind === 'ENTITY') {
      const firstMentionOrder = firstMentionOrderByEntity.get(pin.ref.id) ?? null;
      const currentReadingOrder = sourceDocument?.order ?? null;
      if (firstMentionOrder !== null && currentReadingOrder !== null) {
        temporalScope = firstMentionOrder > currentReadingOrder ? 'LATER' : 'PRIOR_READING_ORDER';
      }
    }
    const exists = pinReferenceExists(pin, snapshot);
    const sourceStatus = exists === true ? 'CURRENT' as const
      : exists === false && pinCoverageComplete ? 'DELETED' as const : 'UNAVAILABLE' as const;
    return { pin, temporalScope, sourceStatus };
  });
  const strictTemporalProfile = ['CONTINUATION', 'REVISION', 'SUMMARY', 'UNBLOCK'].includes(input.profile);
  const visiblePins = pins.filter(item => !(strictTemporalProfile
    && (item.temporalScope === 'LATER' || item.temporalScope === 'LATER_NARRATIVE_TIME')));
  const sceneMemory = input.sceneMemory ? {
    objective: input.sceneMemory.objective.trim().slice(0, 400),
    pov: input.sceneMemory.povEntity?.label ?? null,
    location: input.sceneMemory.place?.label ?? null,
    characters: input.sceneMemory.characters.slice(0, 12).map(character => character.label),
    previousScene: input.sceneMemory.previousScene ? {
      id: input.sceneMemory.previousScene.id,
      title: input.sceneMemory.previousScene.label,
      summary: input.sceneMemory.previousSceneSummary.trim().slice(0, 1_200),
      updatedAt: input.sceneMemory.previousSceneUpdatedAt ?? null,
    } : null,
    notes: input.sceneMemory.notes.slice(0, 6).map(note => note.trim().slice(0, 240)).filter(Boolean),
    openRevisionMarks: input.sceneMemory.openRevisionMarks,
    provenance: 'WRITER_AUTHORED_SCENE_MEMORY' as const,
  } : null;
  const editorContext: NarrativeEditorContext = {
    temporalAnchor: currentEvent ? 'LINKED_EVENT' : execution ? 'UNKNOWN' : 'UNAVAILABLE',
    sceneMemory,
    pins: visiblePins.map(({ pin, sourceStatus, temporalScope }) => ({
      id: pin.id, kind: pin.ref.kind, refId: pin.ref.id, label: pin.ref.label.slice(0, 160),
      note: pin.note.trim().slice(0, 240), sourceStatus, temporalScope, provenance: 'WRITER_PIN' as const,
    })),
    omittedFuturePins: pins.length - visiblePins.length,
    memorySources: {
      modified: memorySourceStatus.MODIFIED,
      deleted: memorySourceStatus.DELETED,
      unavailable: memorySourceStatus.UNAVAILABLE + (input.memorySourcesUnavailable ? 1 : 0),
      later: memorySourceStatus.LATER,
      unverified: memorySourceStatus.UNVERIFIED,
    },
    coverage: input.sceneMemoryUnavailable || input.contextualPinsUnavailable || input.memorySourcesUnavailable ? 'PARTIAL'
      : !execution ? 'PARTIAL' : snapshot?.sourceWarning || execution.snapshotSource === 'OFFLINE_CACHE' ? 'PARTIAL' : 'COMPLETE',
  };
  const unknowns = [
    ...(!execution ? ['Story Compiler aún no está disponible en esta vista; este contexto contiene el manuscrito actual, sin afirmar datos estructurados de la historia.'] : []),
    ...(snapshot && !snapshot.coverage.knowledge ? ['El conocimiento por personaje no está completamente modelado.'] : []),
    ...(snapshot && !snapshot.coverage.timeline ? ['La cronología estructurada aún no está completa.'] : []),
    ...(currentEvent && !currentEvent.locationEntityId ? ['La ubicación de la escena actual no está confirmada.'] : []),
    ...(currentEvent && !currentEvent.displayDate ? ['La fecha narrativa de la escena actual no está confirmada.'] : []),
    ...(execution && !currentEvent ? ['Este documento no tiene un evento narrativo vinculado; se evita asumir su posición frente a capítulos futuros.'] : []),
    ...(snapshot?.projectDna?.pov === 'UNSET' ? ['El POV del proyecto no está confirmado.'] : []),
    ...(execution && !povEntityId ? ['El personaje POV no está confirmado de forma inequívoca; no se comparte conocimiento de otros personajes.'] : []),
    ...(knowledge?.assertions.some(assertion => assertion.status === 'CONFLICTING') ? ['Hay afirmaciones de conocimiento incompatibles para el POV actual; no se eligió una como verdadera.'] : []),
    ...(snapshot?.sourceWarning ? [snapshot.sourceWarning] : []),
    ...(snapshot && !snapshot.coverage.narrativeUnits ? ['Las unidades narrativas cross-format no tienen cobertura completa.'] : []),
    ...(omittedSourceUnits ? ['Se limitaron las unidades narrativas relacionadas a 20; el resto permanece en sus documentos fuente.'] : []),
    ...(omittedSourceText ? ['Parte del material estructurado excede el presupuesto de contexto; consulta su documento fuente para el contenido completo.'] : []),
    ...(withheldFutureSourceUnits ? ['Se omitieron unidades asociadas a eventos posteriores o sin orden temporal verificable.'] : []),
    ...(editorContext.temporalAnchor !== 'LINKED_EVENT' ? ['La unidad actual no tiene un evento temporal inequívoco; no se dedujo el tiempo desde el cursor o la posición de lectura.'] : []),
    ...(input.sceneMemoryUnavailable ? ['La memoria de escena no estuvo disponible; no se reutilizó una copia antigua.'] : []),
    ...(input.contextualPinsUnavailable ? ['Los pines contextuales no pudieron leerse; el contexto de La Musa puede estar incompleto.'] : []),
    ...(editorContext.omittedFuturePins ? ['Se omitieron pines que apuntan a información posterior al punto narrativo actual.'] : []),
    ...(pins.some(pin => pin.sourceStatus === 'UNAVAILABLE') ? ['Algunos pines refieren fuentes que no están disponibles en la cobertura actual; no se tratan como hechos confirmados.'] : []),
    ...(pins.some(pin => pin.sourceStatus === 'DELETED') ? ['Algunos pines refieren fuentes que ya no aparecen en una cobertura completa del proyecto.'] : []),
    ...(editorContext.memorySources.modified ? ['Se omitieron memorias cuya fuente cambió desde que fueron guardadas.'] : []),
    ...(editorContext.memorySources.deleted ? ['Se omitieron memorias asociadas a fuentes eliminadas.'] : []),
    ...(editorContext.memorySources.unavailable ? ['No se pudo verificar una parte de la memoria persistente; no se envió a La Musa.'] : []),
    ...(editorContext.memorySources.later ? ['Se omitieron memorias procedentes de documentos posteriores.'] : []),
    ...(editorContext.memorySources.unverified ? ['Hay notas de memoria sin fuente narrativa verificable; aparecen como notas no confirmadas, no como canon.'] : []),
  ];
  const base = {
    version: '1.1' as const,
    profile: input.profile,
    project: { id: input.projectId, title: input.projectTitle.trim().slice(0, 160) },
    document: {
      id: input.documentId,
      title: input.documentTitle.trim().slice(0, 160),
      locale: input.locale,
      sourceFingerprint: documentSourceFingerprint,
      sourceVersion: documentSourceVersion,
      sourceUpdatedAt: documentSourceUpdatedAt,
      order: sourceDocument?.order ?? null,
    },
    focus: {
      selectedText: input.selectedText?.trim().slice(0, CONTEXT_LIMITS.selectedChars) || null,
      excerpt: input.documentText.trim().slice(-CONTEXT_LIMITS.excerptChars),
      selectionRange: validSelectionRange(input.selectionRange, input.documentText.length),
    },
    freshness: { sourceFingerprint, compilerVersion, compilerSnapshotFingerprint },
    editorContext,
    narrative: {
      currentEventId: currentEvent?.id ?? null,
      narrativeMode: currentEvent ? timelineNarrativeMode(currentEvent) : 'UNKNOWN',
      narrativeDate: currentEvent?.displayDate ?? null,
      sortValue: currentEvent?.sortValue ?? null,
      storyOrder: currentEvent ? timelinePositions.get(currentEvent.id) ?? null : null,
      locationEntityId: currentEvent?.locationEntityId ?? null,
      presentEntityIds: presentEntityIds(snapshot, currentEvent?.id ?? null, input.documentId),
      pov: snapshot?.projectDna?.pov ?? 'UNSET',
      povEntityId,
      tense: snapshot?.projectDna?.tense ?? 'UNSET',
      genre: snapshot?.projectDna?.genre ?? '',
      tone: (snapshot?.projectDna?.tone ?? []).slice(0, 12),
      styleNotes: (snapshot?.projectDna?.styleNotes ?? []).slice(0, 12),
    },
    story: {
      entities: scopedEntities, chapters, timeline, worldState, knowledge, canon, plotThreads, findings, findingCoverage, memories, relationships, intelligence,
      sourceUnits,
      sourceUnitCoverage: snapshot?.narrativeUnitCoverage ?? null,
    },
    unknowns: [...new Set(unknowns)].slice(0, 12),
    provenance: [
      'EDITOR_EXCERPT',
      ...(execution ? ['STORY_COMPILER_SNAPSHOT'] : []),
      ...(memories.length ? ['ASSISTANT_MEMORY_WITH_VERIFIED_FINGERPRINTS'] : []),
      ...(sceneMemory ? ['SCENE_MEMORY_WRITER_AUTHORED'] : []),
      ...(visiblePins.length ? ['CONTEXTUAL_PINS_WRITER_SELECTED'] : []),
      ...(execution?.snapshotSource === 'OFFLINE_CACHE' ? ['OFFLINE_CACHE'] : []),
    ],
  };
  return { ...base, fingerprint: stableHash(base) };
}

export function refingerprintNarrativeContext(context: NarrativeContext): NarrativeContext {
  const { fingerprint: _previous, ...content } = context;
  return { ...content, fingerprint: stableHash(content) };
}

function verifyMemorySource(
  memory: AssistantMemory,
  input: NarrativeContextInput,
  snapshot: StoryCompilerExecution['snapshot'] | undefined,
  currentDocumentFingerprint: string,
  compilerSnapshotFingerprint: string | null,
): 'CURRENT' | 'MODIFIED' | 'DELETED' | 'UNAVAILABLE' | 'UNVERIFIED' {
  if (!assistantMemoryFingerprintMatches(memory)) return 'MODIFIED';
  if (memory.projectId !== input.projectId) return 'UNAVAILABLE';

  if (memory.sourceDocumentId) {
    if (!snapshot) return 'UNAVAILABLE';
    const continuityDocument = snapshot.continuity.documents.find(document => document.id === memory.sourceDocumentId);
    const narrativeUnit = snapshot.narrativeUnits?.find(unit => unit.sourceDocumentId === memory.sourceDocumentId);
    const version = continuityDocument?.version ?? narrativeUnit?.sourceVersion ?? null;
    const updatedAt = continuityDocument?.updatedAt ?? narrativeUnit?.sourceUpdatedAt ?? null;
    if (!continuityDocument && !narrativeUnit) {
      return snapshot.coverage.continuity || snapshot.narrativeUnitCoverage?.complete ? 'DELETED' : 'UNAVAILABLE';
    }
    if (typeof memory.structuredData['sourceVersion'] !== 'number'
      || typeof memory.structuredData['sourceUpdatedAt'] !== 'string') return 'UNAVAILABLE';
    if (memory.structuredData['sourceVersion'] !== version || memory.structuredData['sourceUpdatedAt'] !== updatedAt) return 'MODIFIED';
    if (memory.sourceDocumentId === input.documentId) {
      const sourceFingerprint = memory.structuredData['sourceFingerprint'];
      if (typeof sourceFingerprint !== 'string' || !sourceFingerprint) return 'UNAVAILABLE';
      if (sourceFingerprint !== currentDocumentFingerprint) return 'MODIFIED';
      const currentVersion = input.documentVersion ?? version;
      const currentUpdatedAt = input.documentUpdatedAt ?? updatedAt;
      if (memory.structuredData['sourceVersion'] !== currentVersion
        || memory.structuredData['sourceUpdatedAt'] !== currentUpdatedAt) return 'MODIFIED';
    }
  }

  if (memory.sourceEntityId) {
    if (!snapshot) return 'UNAVAILABLE';
    if (!snapshot.continuity.entities.some(entity => entity.id === memory.sourceEntityId)) {
      return snapshot.coverage.continuity ? 'DELETED' : 'UNAVAILABLE';
    }
  }

  if (memory.kind === 'COMPILER_STATE') {
    if (!compilerSnapshotFingerprint) return 'UNAVAILABLE';
    if (memory.structuredData['snapshotFingerprint'] !== compilerSnapshotFingerprint) return 'MODIFIED';
  }

  return memory.sourceDocumentId || memory.kind === 'COMPILER_STATE' ? 'CURRENT' : 'UNVERIFIED';
}

function pinReferenceExists(pin: ContextualPin, snapshot: StoryCompilerExecution['snapshot'] | undefined): boolean | null {
  if (!snapshot) return null;
  switch (pin.ref.kind) {
    case 'DOCUMENT':
      return snapshot.continuity.documents.some(document => document.id === pin.ref.id)
        || (snapshot.narrativeUnits ?? []).some(unit => unit.sourceDocumentId === pin.ref.id);
    case 'ENTITY':
      return snapshot.continuity.entities.some(entity => entity.id === pin.ref.id);
    case 'TIMELINE_EVENT':
      return snapshot.timelineEvents.some(event => event.id === pin.ref.id);
    case 'PLOT_THREAD':
      return (snapshot.plotThreads ?? []).some(thread => thread.id === pin.ref.id);
    case 'IDEA':
    case 'REVISION_MARK':
    case 'DNA_RULE':
      return null;
  }
}

function validSelectionRange(range: NarrativeContextInput['selectionRange'], textLength: number): { from: number; to: number } | null {
  if (!range || !Number.isInteger(range.from) || !Number.isInteger(range.to)) return null;
  if (range.from < 0 || range.to < range.from || range.to > textLength) return null;
  return { from: range.from, to: range.to };
}

function prioritizeReferencedEntities<T extends { readonly name: string; readonly aliases?: readonly string[] }>(entities: readonly T[], text: string): T[] {
  const normalized = text.toLocaleLowerCase('es');
  return [...entities].sort((left, right) => entityMentionScore(right, normalized) - entityMentionScore(left, normalized));
}

function entityMentionScore(entity: { readonly name: string; readonly aliases?: readonly string[] }, text: string): number {
  return [entity.name, ...(entity.aliases ?? [])].reduce((score, name) => {
    const normalized = name.trim().toLocaleLowerCase('es');
    if (!normalized) return score;
    return score + (text.includes(`@${normalized}`) ? 20 : text.includes(normalized) ? 5 : 0);
  }, 0);
}

/** Shared safe temporal anchor policy for editor context and the inspector. */
export function resolveCurrentSceneEvent<T extends { readonly id: string; readonly documentId: string | null; readonly sortValue: number | null; readonly createdAt: Date }>(events: readonly T[], documentId: string, linkedEventId: string | null): T | null {
  const explicitlyLinked = linkedEventId ? events.find(event => event.id === linkedEventId && event.documentId === documentId) : undefined;
  if (explicitlyLinked) return explicitlyLinked;
  const candidates = events.filter(event => event.documentId === documentId);
  // A lone document event is a defensible fallback. If the document contains
  // multiple scenes/events and none is explicitly linked to the editor point,
  // choosing the chronologically last one would manufacture precision.
  if (candidates.length !== 1) return null;
  return candidates[0] ?? null;
}

function prioritizeTimelineEvents<T extends { readonly id: string; readonly documentId: string | null; readonly sortValue: number | null }>(
  events: readonly T[],
  participations: readonly { readonly eventId: string; readonly entityId: string }[],
  documentId: string,
  currentSortValue: number | null,
  referencedEntityIds: ReadonlySet<string>,
): T[] {
  const participantsByEvent = new Map<string, Set<string>>();
  for (const participation of participations) {
    const ids = participantsByEvent.get(participation.eventId) ?? new Set<string>();
    ids.add(participation.entityId);
    participantsByEvent.set(participation.eventId, ids);
  }
  const score = (event: T): number => {
    const participantMatches = [...(participantsByEvent.get(event.id) ?? [])].filter(id => referencedEntityIds.has(id)).length;
    const distance = currentSortValue !== null && event.sortValue !== null ? Math.abs(currentSortValue - event.sortValue) : 100;
    return (event.documentId === documentId ? 1_000 : 0) + participantMatches * 100 - Math.min(100, distance);
  };
  return [...events].sort((left, right) => score(right) - score(left) || left.id.localeCompare(right.id));
}

function presentEntityIds(snapshot: StoryCompilerExecution['snapshot'] | undefined, eventId: string | null, documentId: string): string[] {
  if (!snapshot) return [];
  const fromEvent = eventId
    ? snapshot.timelineParticipations.filter(item => item.eventId === eventId).map(item => item.entityId)
    : [];
  const fromDocument = snapshot.continuity.mentions
    .filter(mention => mention.documentId === documentId)
    .map(mention => mention.entityId);
  return [...new Set([...fromEvent, ...fromDocument])].slice(0, 40);
}
