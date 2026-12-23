import {
  StoryBeat,
  StoryCausalRelation,
  StoryPromiseStatus,
  StorySetupStatus,
} from "../plot/plot.models";
import {
  compareStoryChronology,
  storyTimeIndex,
  storyTimeOf,
} from "../timeline/temporal-semantics";
import {
  StoryEvidence,
  StoryFindingDraft,
  StoryFindingSeverity,
  StorySourceLocation,
} from "./story-compiler.models";
import { StoryCompilerSnapshot } from "./story-compiler.snapshot";
import { stableHash } from "./story-fingerprint";
import {
  StoryCanonContract,
  StoryCanonObservation,
  StoryCanonOutcome,
  StoryCausalEdge,
  StoryIntelligenceGraph,
  StoryNarrativePromise,
  StorySetupMarker,
} from "./story-intelligence.models";
import { StoryRuleRegistry } from "./story-rule-registry";
import { StoryAnalysisScope } from "./story-analysis-scope";

export const STORY_INTELLIGENCE_RULE_IDS = {
  canonViolation: "CANON_CONTRACT_VIOLATION_001",
  canonUnknown: "CANON_UNKNOWN_CONTRACT_001",
  canonStaleVersion: "CANON_STALE_VERSION_REFERENCE_001",
  causalBroken: "CAUSAL_BROKEN_CHAIN_001",
  causalOrder: "CAUSAL_ORDER_CONFLICT_001",
  causalCycle: "CAUSAL_CYCLE_001",
  setupOpen: "SETUP_OPEN_TOO_LONG_001",
  setupBrokenPayoff: "SETUP_PAYOFF_REFERENCE_BROKEN_001",
  payoffWithoutSetup: "PAYOFF_WITHOUT_SETUP_001",
  threadEmpty: "PLOT_ACTIVE_WITHOUT_BEATS_001",
  threadClosure: "PLOT_RESOLVED_WITHOUT_CLOSURE_001",
  threadLateResumption: "PLOT_THREAD_LATE_RESUMPTION_001",
  promiseOverdue: "NARRATIVE_PROMISE_OVERDUE_001",
  promiseOrder: "NARRATIVE_PROMISE_ORDER_001",
} as const;

export interface StoryIntelligenceAnalysis {
  readonly graph: StoryIntelligenceGraph;
  readonly findings: readonly StoryFindingDraft[];
}

const CAUSAL_RELATIONS = new Set<StoryCausalRelation>([
  "CAUSES",
  "ENABLES",
  "REQUIRES",
  "RESULTS_IN",
]);
const SETUP_STATUSES = new Set<StorySetupStatus>([
  "OPEN",
  "PLANNED",
  "INTENTIONAL",
  "RESOLVED",
]);
const PROMISE_STATUSES = new Set<StoryPromiseStatus>([
  "OPEN",
  "PLANNED",
  "FULFILLED",
  "WAIVED",
]);
const CANON_OUTCOMES = new Set<StoryCanonOutcome>([
  "SATISFIED",
  "VIOLATED",
  "EXEMPT",
  "UNKNOWN",
]);
const SETUP_TYPES = new Set(["SETUP", "SEED", "QUESTION", "CLUE"]);
const PAYOFF_TYPES = new Set(["REVELATION", "RESOLUTION", "FULFILLMENT"]);

export function buildStoryIntelligenceGraph(
  snapshot: StoryCompilerSnapshot,
  scope?: StoryAnalysisScope | null,
): StoryIntelligenceGraph {
  const threads = (snapshot.plotThreads ?? []).filter(thread =>
    !scope || scope.threadIds.has(thread.id));
  const beats = (snapshot.plotBeats ?? []).filter(beat => !scope
    || scope.beatIds.has(beat.id) || scope.threadIds.has(beat.storyThreadId)
    || Boolean(beat.documentId && scope.documentIds.has(beat.documentId))
    || Boolean(beat.timelineEventId && scope.eventIds.has(beat.timelineEventId)));
  const causalEdges = dedupeEdges(
    beats.flatMap((beat) => causalEdgesFromBeat(beat)),
  );
  return {
    contracts: snapshot.canonContracts ?? [],
    observations: snapshot.timelineEvents
      .filter(event => !scope || scope.eventIds.has(event.id)
        || Boolean(event.documentId && scope.documentIds.has(event.documentId)))
      .flatMap((event) => canonObservations(event.id, event.metadata["canonObservations"])),
    threads,
    beats,
    causalEdges,
    setups: beats
      .filter((beat) => SETUP_TYPES.has(beat.beatType))
      .map(setupMarker),
    promises: beats
      .filter(
        (beat) =>
          beat.beatType === "PROMISE" || isRecord(beat.metadata["promise"]),
      )
      .map(narrativePromise),
  };
}

export function analyzeStoryIntelligence(
  snapshot: StoryCompilerSnapshot,
  registry: StoryRuleRegistry,
  enabledRuleIds: ReadonlySet<string> = new Set(
    Object.values(STORY_INTELLIGENCE_RULE_IDS),
  ),
  scope?: StoryAnalysisScope | null,
): StoryIntelligenceAnalysis {
  if (!Object.values(STORY_INTELLIGENCE_RULE_IDS)
    .some(ruleId => enabledRuleIds.has(ruleId))) {
    return {
      graph: {
        contracts: [], observations: [], threads: [], beats: [], causalEdges: [],
        setups: [], promises: [],
      },
      findings: [],
    };
  }
  const graph = buildStoryIntelligenceGraph(snapshot, scope);
  const findings: StoryFindingDraft[] = [];
  const beats = new Map(graph.beats.map((beat) => [beat.id, beat]));
  const threads = new Map(graph.threads.map((thread) => [thread.id, thread]));
  const eventRank = orderedEventRanks(snapshot);
  const documentOrder = new Map(
    snapshot.continuity.documents.map((document) => [
      document.id,
      document.order,
    ]),
  );
  const latestDocumentOrder = Math.max(0, ...documentOrder.values());

  analyzeCanon(graph, snapshot, registry, enabledRuleIds, eventRank, findings);
  analyzeCausalGraph(
    graph,
    beats,
    snapshot,
    registry,
    enabledRuleIds,
    eventRank,
    documentOrder,
    findings,
  );
  analyzeSetups(
    graph,
    beats,
    snapshot,
    registry,
    enabledRuleIds,
    documentOrder,
    latestDocumentOrder,
    findings,
  );
  analyzeThreads(
    graph,
    threads,
    snapshot,
    registry,
    enabledRuleIds,
    documentOrder,
    latestDocumentOrder,
    findings,
  );
  analyzePromises(
    graph,
    beats,
    snapshot,
    registry,
    enabledRuleIds,
    eventRank,
    documentOrder,
    findings,
  );
  return { graph, findings };
}

function analyzeCanon(
  graph: StoryIntelligenceGraph,
  snapshot: StoryCompilerSnapshot,
  registry: StoryRuleRegistry,
  enabled: ReadonlySet<string>,
  eventRank: ReadonlyMap<string, number>,
  findings: StoryFindingDraft[],
): void {
  const byKey = group(
    graph.contracts.filter((contract) => contract.enabled),
    (contract) => contract.contractKey,
  );
  for (const observation of graph.observations) {
    const event = snapshot.timelineEvents.find(
      (item) => item.id === observation.eventId,
    );
    const versions = byKey.get(observation.contractKey) ?? [];
    const active = activeCanonVersion(versions, observation.eventId, eventRank);
    if (!active) {
      if (enabled.has(STORY_INTELLIGENCE_RULE_IDS.canonUnknown)) {
        findings.push(
          draft(registry, STORY_INTELLIGENCE_RULE_IDS.canonUnknown, {
            type: "CANON_UNKNOWN_CONTRACT",
            title: "Contrato de canon no disponible",
            message: `El evento referencia “${observation.contractKey}”, pero no existe una versión vigente en ese punto.`,
            documentId: event?.documentId ?? null,
            eventId: observation.eventId,
            entities: observation.entityIds,
            metadata: { contractKey: observation.contractKey },
          }),
        );
      }
      continue;
    }
    if (
      observation.expectedVersion !== null &&
      observation.expectedVersion !== active.version &&
      enabled.has(STORY_INTELLIGENCE_RULE_IDS.canonStaleVersion)
    ) {
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.canonStaleVersion, {
          type: "CANON_STALE_VERSION_REFERENCE",
          title: "El evento usa otra versión del canon",
          message: `Esperaba la versión ${observation.expectedVersion}, pero la versión vigente de “${active.title}” es ${active.version}.`,
          documentId: event?.documentId ?? null,
          eventId: observation.eventId,
          entities: observation.entityIds,
          metadata: { contractId: active.id, contractKey: active.contractKey },
        }),
      );
    }
    const exempt =
      observation.outcome === "EXEMPT" ||
      observation.entityIds.some((entityId) =>
        active.exceptions.includes(entityId),
      );
    if (
      observation.outcome !== "VIOLATED" ||
      exempt ||
      !enabled.has(STORY_INTELLIGENCE_RULE_IDS.canonViolation)
    )
      continue;
    findings.push(
      draft(registry, STORY_INTELLIGENCE_RULE_IDS.canonViolation, {
        type: "CANON_CONTRACT_VIOLATION",
        title: `Posible ruptura de canon: ${active.title}`,
        message:
          observation.reason ||
          active.description ||
          "El evento fue marcado como incompatible con una regla explícita del universo.",
        severity: active.severity,
        documentId: event?.documentId ?? null,
        eventId: observation.eventId,
        entities: observation.entityIds,
        metadata: {
          contractId: active.id,
          contractKey: active.contractKey,
          contractVersion: active.version,
          condition: active.condition,
          constraint: active.constraint,
        },
      }),
    );
  }
}

function analyzeCausalGraph(
  graph: StoryIntelligenceGraph,
  beats: ReadonlyMap<string, StoryBeat>,
  snapshot: StoryCompilerSnapshot,
  registry: StoryRuleRegistry,
  enabled: ReadonlySet<string>,
  eventRank: ReadonlyMap<string, number>,
  documentOrder: ReadonlyMap<string, number>,
  findings: StoryFindingDraft[],
): void {
  for (const edge of graph.causalEdges) {
    const source = beats.get(edge.sourceBeatId);
    const target = beats.get(edge.targetBeatId);
    if (!source || !target) {
      if (enabled.has(STORY_INTELLIGENCE_RULE_IDS.causalBroken)) {
        findings.push(
          draft(registry, STORY_INTELLIGENCE_RULE_IDS.causalBroken, {
            type: "BROKEN_CAUSAL_CHAIN",
            title: "Cadena causal incompleta",
            message:
              "Un beat depende de otro beat que ya no está disponible en el proyecto.",
            documentId: target?.documentId ?? null,
            eventId: target?.timelineEventId ?? null,
            entities: [],
            metadata: { ...edge },
          }),
        );
      }
      continue;
    }
    if (
      enabled.has(STORY_INTELLIGENCE_RULE_IDS.causalOrder) &&
      compareCausalOrder(source, target, snapshot, eventRank, documentOrder) > 0
    ) {
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.causalOrder, {
          type: "CAUSAL_EFFECT_PRECEDES_CAUSE",
          title: "El efecto aparece antes que su causa",
          message: `“${target.description}” depende de “${source.description}”, pero el orden estructurado los presenta al revés.`,
          documentId: target.documentId,
          eventId: target.timelineEventId,
          entities: [],
          metadata: { ...edge },
          extra: beatLocation(source),
        }),
      );
    }
  }
  if (enabled.has(STORY_INTELLIGENCE_RULE_IDS.causalCycle)) {
    for (const cycle of causalCycles(graph.causalEdges, beats)) {
      const target = beats.get(cycle[0]!);
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.causalCycle, {
          type: "CAUSAL_CYCLE",
          title: "Dependencia causal circular",
          message:
            "Esta cadena vuelve a su propio origen; ninguna causa puede resolverse primero.",
          documentId: target?.documentId ?? null,
          eventId: target?.timelineEventId ?? null,
          entities: [],
          metadata: { beatIds: cycle },
        }),
      );
    }
  }
}

function analyzeSetups(
  graph: StoryIntelligenceGraph,
  beats: ReadonlyMap<string, StoryBeat>,
  snapshot: StoryCompilerSnapshot,
  registry: StoryRuleRegistry,
  enabled: ReadonlySet<string>,
  documentOrder: ReadonlyMap<string, number>,
  latestDocumentOrder: number,
  findings: StoryFindingDraft[],
): void {
  const linkedPayoffs = new Set<string>();
  for (const setup of graph.setups) {
    if (setup.payoffBeatId) linkedPayoffs.add(setup.payoffBeatId);
    const beat = beats.get(setup.beatId)!;
    const payoff = setup.payoffBeatId ? beats.get(setup.payoffBeatId) : null;
    if (
      setup.payoffBeatId &&
      !payoff &&
      enabled.has(STORY_INTELLIGENCE_RULE_IDS.setupBrokenPayoff)
    ) {
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.setupBrokenPayoff, {
          type: "SETUP_PAYOFF_REFERENCE_BROKEN",
          title: "Payoff enlazado no disponible",
          message: `El setup “${beat.description}” conserva un enlace a un payoff eliminado o inaccesible.`,
          documentId: beat.documentId,
          eventId: beat.timelineEventId,
          entities: [],
          metadata: { setupBeatId: beat.id, payoffBeatId: setup.payoffBeatId },
        }),
      );
    }
    if (
      setup.status !== "OPEN" ||
      payoff ||
      !enabled.has(STORY_INTELLIGENCE_RULE_IDS.setupOpen)
    )
      continue;
    const order = beatDocumentOrder(beat, snapshot, documentOrder);
    if (order === null || latestDocumentOrder - order < setup.maxGapDocuments)
      continue;
    findings.push(
      draft(registry, STORY_INTELLIGENCE_RULE_IDS.setupOpen, {
        type: "SETUP_OPEN_TOO_LONG",
        title: "Setup aún sin payoff",
        message: `“${beat.description}” lleva ${latestDocumentOrder - order} capítulos abierto. Puede ser intencional, planificado o necesitar resolución.`,
        documentId: beat.documentId,
        eventId: beat.timelineEventId,
        entities: [],
        metadata: {
          setupBeatId: beat.id,
          maxGapDocuments: setup.maxGapDocuments,
        },
      }),
    );
  }
  for (const edge of graph.causalEdges) {
    if (graph.setups.some((setup) => setup.beatId === edge.sourceBeatId))
      linkedPayoffs.add(edge.targetBeatId);
  }
  if (!enabled.has(STORY_INTELLIGENCE_RULE_IDS.payoffWithoutSetup)) return;
  for (const beat of graph.beats.filter((item) =>
    PAYOFF_TYPES.has(item.beatType),
  )) {
    if (linkedPayoffs.has(beat.id)) continue;
    findings.push(
      draft(registry, STORY_INTELLIGENCE_RULE_IDS.payoffWithoutSetup, {
        type: "PAYOFF_WITHOUT_SETUP",
        title: "Resolución sin setup enlazado",
        message: `“${beat.description}” funciona como payoff, pero no tiene una preparación estructurada asociada.`,
        documentId: beat.documentId,
        eventId: beat.timelineEventId,
        entities: [],
        metadata: { payoffBeatId: beat.id, threadId: beat.storyThreadId },
      }),
    );
  }
}

function analyzeThreads(
  graph: StoryIntelligenceGraph,
  threads: ReadonlyMap<string, StoryIntelligenceGraph["threads"][number]>,
  snapshot: StoryCompilerSnapshot,
  registry: StoryRuleRegistry,
  enabled: ReadonlySet<string>,
  documentOrder: ReadonlyMap<string, number>,
  latestDocumentOrder: number,
  findings: StoryFindingDraft[],
): void {
  const beatsByThread = group(graph.beats, (beat) => beat.storyThreadId);
  for (const thread of graph.threads) {
    const items = beatsByThread.get(thread.id) ?? [];
    if (
      thread.status === "ACTIVE" &&
      !items.length &&
      enabled.has(STORY_INTELLIGENCE_RULE_IDS.threadEmpty)
    ) {
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.threadEmpty, {
          type: "PLOT_ACTIVE_WITHOUT_BEATS",
          title: "Hilo activo sin beats",
          message: `“${thread.title}” está activo, pero todavía no registra ningún punto narrativo.`,
          documentId: null,
          eventId: null,
          entities: [],
          metadata: { threadId: thread.id },
        }),
      );
    }
    if (
      thread.status === "RESOLVED" &&
      !items.some((item) => PAYOFF_TYPES.has(item.beatType)) &&
      enabled.has(STORY_INTELLIGENCE_RULE_IDS.threadClosure)
    ) {
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.threadClosure, {
          type: "PLOT_RESOLVED_WITHOUT_CLOSURE",
          title: "Hilo resuelto sin cierre estructurado",
          message: `“${thread.title}” figura como resuelto, pero no tiene revelación, cumplimiento o resolución.`,
          documentId: null,
          eventId: null,
          entities: [],
          metadata: { threadId: thread.id },
        }),
      );
    }
    const ordered = items
      .map((beat) => ({
        beat,
        order: beatDocumentOrder(beat, snapshot, documentOrder),
      }))
      .filter(
        (item): item is { beat: StoryBeat; order: number } =>
          item.order !== null,
      )
      .sort(
        (left, right) =>
          left.order - right.order || left.beat.position - right.beat.position,
      );
    if (thread.status === "ACTIVE" && ordered.length) {
      const last = ordered.at(-1)!;
      const dormantGap = positiveInteger(
        thread.metadata["dormantGapDocuments"],
        6,
        1,
        100,
      );
      if (
        latestDocumentOrder - last.order >= dormantGap &&
        enabled.has(STORY_INTELLIGENCE_RULE_IDS.threadLateResumption)
      ) {
        findings.push(
          draft(registry, STORY_INTELLIGENCE_RULE_IDS.threadLateResumption, {
            type: "PLOT_EXPLICIT_THREAD_DORMANT",
            title: "Hilo explícito sin actividad reciente",
            message: `“${thread.title}” permanece activo, pero no registra beats durante ${latestDocumentOrder - last.order} capítulos.`,
            documentId: last.beat.documentId,
            eventId: last.beat.timelineEventId,
            entities: [],
            metadata: {
              threadId: thread.id,
              gap: latestDocumentOrder - last.order,
            },
          }),
        );
      }
    }
    if (!enabled.has(STORY_INTELLIGENCE_RULE_IDS.threadLateResumption))
      continue;
    const resumptionGap = positiveInteger(
      thread.metadata["resumptionGapDocuments"],
      8,
      2,
      100,
    );
    for (let index = 1; index < ordered.length; index += 1) {
      const gap = ordered[index]!.order - ordered[index - 1]!.order;
      if (gap < resumptionGap) continue;
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.threadLateResumption, {
          type: "PLOT_THREAD_LATE_RESUMPTION",
          title: "Hilo retomado tras una pausa larga",
          message: `“${thread.title}” reaparece después de ${gap} capítulos sin beats registrados.`,
          documentId: ordered[index]!.beat.documentId,
          eventId: ordered[index]!.beat.timelineEventId,
          entities: [],
          metadata: { threadId: thread.id, gap },
        }),
      );
    }
  }
  void threads;
}

function analyzePromises(
  graph: StoryIntelligenceGraph,
  beats: ReadonlyMap<string, StoryBeat>,
  snapshot: StoryCompilerSnapshot,
  registry: StoryRuleRegistry,
  enabled: ReadonlySet<string>,
  eventRank: ReadonlyMap<string, number>,
  documentOrder: ReadonlyMap<string, number>,
  findings: StoryFindingDraft[],
): void {
  const latestSort = Math.max(
    Number.NEGATIVE_INFINITY,
    ...snapshot.timelineEvents
      .map(storyTimeOf)
      .filter((value): value is number => value !== null),
  );
  const latestEventRank = Math.max(-1, ...eventRank.values());
  for (const promise of graph.promises) {
    const beat = beats.get(promise.beatId)!;
    const fulfilled = promise.fulfilledByBeatId
      ? beats.get(promise.fulfilledByBeatId)
      : null;
    if (
      promise.status === "OPEN" &&
      !fulfilled &&
      enabled.has(STORY_INTELLIGENCE_RULE_IDS.promiseOverdue)
    ) {
      const deadlinePassed = promise.deadlineEventId
        ? (eventRank.get(promise.deadlineEventId) ?? Number.POSITIVE_INFINITY) <
          latestEventRank
        : promise.deadlineSortValue !== null &&
          latestSort > promise.deadlineSortValue;
      if (deadlinePassed) {
        findings.push(
          draft(registry, STORY_INTELLIGENCE_RULE_IDS.promiseOverdue, {
            type: "NARRATIVE_PROMISE_OVERDUE",
            title: "Promesa narrativa vencida",
            message: `“${beat.description}” superó su límite narrativo sin un cumplimiento enlazado.`,
            documentId: beat.documentId,
            eventId: beat.timelineEventId,
            entities: [],
            metadata: {
              promiseBeatId: beat.id,
              deadlineEventId: promise.deadlineEventId,
            },
            extra: promise.deadlineEventId
              ? {
                  documentId: null,
                  sceneId: null,
                  eventId: promise.deadlineEventId,
                  entityId: null,
                  from: null,
                  to: null,
                }
              : undefined,
          }),
        );
      }
    }
    if (!fulfilled || !enabled.has(STORY_INTELLIGENCE_RULE_IDS.promiseOrder))
      continue;
    if (
      comparePresentationOrder(beat, fulfilled, snapshot, eventRank, documentOrder) > 0
    ) {
      findings.push(
        draft(registry, STORY_INTELLIGENCE_RULE_IDS.promiseOrder, {
          type: "NARRATIVE_PROMISE_FULFILLED_BEFORE_MADE",
          title: "La promesa se cumple antes de formularse",
          message: `El cumplimiento “${fulfilled.description}” precede a la promesa “${beat.description}”.`,
          documentId: fulfilled.documentId,
          eventId: fulfilled.timelineEventId,
          entities: [],
          metadata: { promiseBeatId: beat.id, fulfillmentBeatId: fulfilled.id },
          extra: beatLocation(beat),
        }),
      );
    }
  }
}

function canonObservations(
  eventId: string,
  value: unknown,
): StoryCanonObservation[] {
  return array(value).flatMap((item, index) => {
    if (!isRecord(item)) return [];
    const contractKey = text(item["contractKey"]).trim();
    const outcome = enumValue(item["outcome"], CANON_OUTCOMES, "UNKNOWN");
    if (!contractKey || outcome === "UNKNOWN") return [];
    const expectedVersion = finiteNumber(item["expectedVersion"]);
    return [
      {
        id: `${eventId}:${contractKey}:${index}`,
        eventId,
        contractKey,
        expectedVersion:
          expectedVersion === null
            ? null
            : Math.max(1, Math.floor(expectedVersion)),
        outcome,
        reason: text(item["reason"]).slice(0, 500),
        entityIds: [
          ...new Set(array(item["entityIds"]).map(text).filter(Boolean)),
        ],
      },
    ];
  });
}

function causalEdgesFromBeat(beat: StoryBeat): StoryCausalEdge[] {
  const edges: StoryCausalEdge[] = [];
  if (beat.causedByBeatId) {
    edges.push({
      sourceBeatId: beat.causedByBeatId,
      targetBeatId: beat.id,
      relation: beat.causalRelation,
      threadId: beat.storyThreadId,
    });
  }
  for (const item of array(beat.metadata["causalLinks"])) {
    if (!isRecord(item)) continue;
    const sourceBeatId = text(item["sourceBeatId"]);
    if (!sourceBeatId) continue;
    edges.push({
      sourceBeatId,
      targetBeatId: beat.id,
      relation: enumValue(item["relation"], CAUSAL_RELATIONS, "CAUSES"),
      threadId: beat.storyThreadId,
    });
  }
  return edges;
}

function setupMarker(beat: StoryBeat): StorySetupMarker {
  return {
    beatId: beat.id,
    threadId: beat.storyThreadId,
    status: enumValue(beat.metadata["setupStatus"], SETUP_STATUSES, "OPEN"),
    payoffBeatId: text(beat.metadata["payoffBeatId"]) || null,
    maxGapDocuments: positiveInteger(
      beat.metadata["maxGapDocuments"],
      6,
      1,
      100,
    ),
  };
}

function narrativePromise(beat: StoryBeat): StoryNarrativePromise {
  const metadata = isRecord(beat.metadata["promise"])
    ? beat.metadata["promise"]
    : beat.metadata;
  return {
    beatId: beat.id,
    threadId: beat.storyThreadId,
    status: enumValue(
      metadata["status"] ?? metadata["promiseStatus"],
      PROMISE_STATUSES,
      "OPEN",
    ),
    deadlineEventId: text(metadata["deadlineEventId"]) || null,
    deadlineSortValue: finiteNumber(metadata["deadlineSortValue"]),
    fulfilledByBeatId: text(metadata["fulfilledByBeatId"]) || null,
  };
}

function activeCanonVersion(
  versions: readonly StoryCanonContract[],
  eventId: string,
  eventRank: ReadonlyMap<string, number>,
): StoryCanonContract | null {
  const rank = eventRank.get(eventId);
  return (
    [...versions]
      .filter((contract) => {
        if (rank === undefined)
          return !contract.activeFromEventId && !contract.activeUntilEventId;
        const from = contract.activeFromEventId
          ? eventRank.get(contract.activeFromEventId)
          : undefined;
        const until = contract.activeUntilEventId
          ? eventRank.get(contract.activeUntilEventId)
          : undefined;
        return (
          (from === undefined || rank >= from) &&
          (until === undefined || rank < until)
        );
      })
      .sort((left, right) => right.version - left.version)[0] ?? null
  );
}

function orderedEventRanks(
  snapshot: StoryCompilerSnapshot,
): Map<string, number> {
  return new Map(storyTimeIndex(snapshot.timelineEvents));
}

function compareCausalOrder(
  left: StoryBeat,
  right: StoryBeat,
  snapshot: StoryCompilerSnapshot,
  eventRank: ReadonlyMap<string, number>,
  documentOrder: ReadonlyMap<string, number>,
): number {
  const leftTimelineEvent = left.timelineEventId
    ? snapshot.timelineEvents.find((event) => event.id === left.timelineEventId)
    : null;
  const rightTimelineEvent = right.timelineEventId
    ? snapshot.timelineEvents.find((event) => event.id === right.timelineEventId)
    : null;
  if (leftTimelineEvent && rightTimelineEvent) {
    const relation = compareStoryChronology(leftTimelineEvent, rightTimelineEvent);
    if (relation === "BEFORE") return -1;
    if (relation === "AFTER") return 1;
    if (relation === "SIMULTANEOUS") return 0;
  }
  return comparePresentationOrder(left, right, snapshot, eventRank, documentOrder);
}

function comparePresentationOrder(
  left: StoryBeat,
  right: StoryBeat,
  snapshot: StoryCompilerSnapshot,
  eventRank: ReadonlyMap<string, number>,
  documentOrder: ReadonlyMap<string, number>,
): number {
  const leftDocument = beatDocumentOrder(left, snapshot, documentOrder);
  const rightDocument = beatDocumentOrder(right, snapshot, documentOrder);
  if (leftDocument !== null && rightDocument !== null)
    return leftDocument - rightDocument;
  const leftEvent = left.timelineEventId
    ? eventRank.get(left.timelineEventId)
    : undefined;
  const rightEvent = right.timelineEventId
    ? eventRank.get(right.timelineEventId)
    : undefined;
  if (leftEvent !== undefined && rightEvent !== undefined)
    return leftEvent - rightEvent;
  return left.storyThreadId === right.storyThreadId
    ? left.position - right.position
    : 0;
}

function beatDocumentOrder(
  beat: StoryBeat,
  snapshot: StoryCompilerSnapshot,
  documentOrder: ReadonlyMap<string, number>,
): number | null {
  const eventDocumentId = beat.timelineEventId
    ? snapshot.timelineEvents.find((event) => event.id === beat.timelineEventId)
        ?.documentId
    : null;
  const id = beat.documentId ?? eventDocumentId;
  return id ? (documentOrder.get(id) ?? null) : null;
}

function causalCycles(
  edges: readonly StoryCausalEdge[],
  beats: ReadonlyMap<string, StoryBeat>,
): string[][] {
  const outgoing = new Map<string, string[]>();
  for (const edge of edges) {
    if (!beats.has(edge.sourceBeatId) || !beats.has(edge.targetBeatId))
      continue;
    outgoing.set(edge.sourceBeatId, [
      ...(outgoing.get(edge.sourceBeatId) ?? []),
      edge.targetBeatId,
    ]);
  }
  const visited = new Set<string>();
  const active = new Set<string>();
  const path: string[] = [];
  const cycles = new Map<string, string[]>();
  const walk = (node: string): void => {
    if (active.has(node)) {
      const start = path.indexOf(node);
      const cycle = path.slice(start);
      const key = [...cycle].sort().join(":");
      if (!cycles.has(key)) cycles.set(key, [...cycle].sort());
      return;
    }
    if (visited.has(node)) return;
    visited.add(node);
    active.add(node);
    path.push(node);
    for (const target of [...(outgoing.get(node) ?? [])].sort()) walk(target);
    path.pop();
    active.delete(node);
  };
  for (const beatId of [...beats.keys()].sort()) walk(beatId);
  return [...cycles.values()];
}

function draft(
  registry: StoryRuleRegistry,
  ruleId: string,
  input: {
    type: string;
    title: string;
    message: string;
    severity?: StoryFindingSeverity;
    documentId: string | null;
    eventId: string | null;
    entities: readonly string[];
    metadata: Readonly<Record<string, unknown>>;
    extra?: StorySourceLocation;
  },
): StoryFindingDraft {
  const definition = registry.require(ruleId);
  const primary = location(
    input.documentId,
    input.eventId,
    input.entities[0] ?? null,
  );
  const evidence: StoryEvidence[] = [
    evidenceItem(
      "EVENT",
      "Registro estructurado de Story Intelligence",
      primary,
      input.metadata,
    ),
  ];
  if (input.extra)
    evidence.push(
      evidenceItem(
        "EVENT",
        "Dependencia estructurada relacionada",
        input.extra,
        input.metadata,
      ),
    );
  return {
    ruleId,
    category: definition.category,
    type: input.type,
    severity: input.severity ?? definition.defaultSeverity,
    confidence: definition.defaultConfidence,
    title: input.title,
    message: input.message,
    chapterId: input.documentId,
    sceneId: null,
    entities: [...new Set(input.entities)],
    evidence,
    sourceLocations: evidence.map((item) => item.location),
    metadata: { sourceSystem: "STORY_COMPILER", ...input.metadata },
  };
}

function evidenceItem(
  kind: StoryEvidence["kind"],
  label: string,
  source: StorySourceLocation,
  metadata: Readonly<Record<string, unknown>>,
): StoryEvidence {
  return {
    id: `evidence_${stableHash({ kind, source, metadata })}`,
    kind,
    label,
    location: source,
    excerptHash: null,
    metadata,
  };
}

function location(
  documentId: string | null,
  eventId: string | null,
  entityId: string | null,
): StorySourceLocation {
  return { documentId, sceneId: null, eventId, entityId, from: null, to: null };
}
function beatLocation(beat: StoryBeat): StorySourceLocation {
  return location(beat.documentId, beat.timelineEventId, null);
}
function dedupeEdges(edges: readonly StoryCausalEdge[]): StoryCausalEdge[] {
  return [
    ...new Map(
      edges.map((edge) => [
        `${edge.sourceBeatId}:${edge.targetBeatId}:${edge.relation}`,
        edge,
      ]),
    ).values(),
  ];
}
function group<T>(
  items: readonly T[],
  key: (item: T) => string,
): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const item of items)
    result.set(key(item), [...(result.get(key(item)) ?? []), item]);
  return result;
}
function positiveInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const number = finiteNumber(value);
  return number === null
    ? fallback
    : Math.max(min, Math.min(max, Math.floor(number)));
}
function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function enumValue<T>(value: unknown, values: ReadonlySet<T>, fallback: T): T {
  return values.has(value as T) ? (value as T) : fallback;
}
function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
