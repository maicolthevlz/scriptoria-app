import {
  StoryCompilerBuild,
  StoryCompilerRunRecord,
  StoryDirtyNode,
  StoryDirtyNodeKind,
  StoryFinding,
  StorySnapshotNodeFingerprint,
  StorySourceLocation,
} from "./story-compiler.models";
import {
  StoryBuildComparison,
  StoryBuildNodeChange,
  StoryBuildRuleChange,
  StoryChangeTarget,
  StoryImpactNode,
  StoryImpactReport,
  StoryUsage,
  StoryUsageKind,
} from "./story-change-intelligence.models";
import { stableHash } from "./story-fingerprint";
import { planStoryAnalysis } from "./story-incremental";
import { STORY_COMPILER_RULES } from "./story-rule-registry";
import { StoryCompilerSnapshot } from "./story-compiler.snapshot";

const EMPTY_LOCATION: StorySourceLocation = {
  documentId: null,
  sceneId: null,
  eventId: null,
  entityId: null,
  from: null,
  to: null,
};

interface StoryUsageQueryIndex {
  readonly mentionsByEntity: ReadonlyMap<string, StoryCompilerSnapshot['continuity']['mentions']>;
  readonly mentionsByDocument: ReadonlyMap<string, StoryCompilerSnapshot['continuity']['mentions']>;
  readonly contextEventsByEntity: ReadonlyMap<string, StoryCompilerSnapshot['continuity']['events']>;
  readonly participationsByEntity: ReadonlyMap<string, StoryCompilerSnapshot['timelineParticipations']>;
  readonly participationsByEvent: ReadonlyMap<string, StoryCompilerSnapshot['timelineParticipations']>;
  readonly statesByEntity: ReadonlyMap<string, StoryCompilerSnapshot['timelineStates']>;
  readonly statesByBoundaryEvent: ReadonlyMap<string, StoryCompilerSnapshot['timelineStates']>;
  readonly threadsByEntity: ReadonlyMap<string, StoryCompilerSnapshot['continuity']['threads']>;
  readonly findingsByDocument: ReadonlyMap<string, StoryCompilerSnapshot['narrativeFindings']>;
}

const USAGE_INDEX = new WeakMap<StoryCompilerSnapshot, StoryUsageQueryIndex>();

/**
 * Finds only explicit structured references. It never guesses names from prose,
 * which keeps the feature useful even when aliases overlap.
 */
export function findStoryUsages(
  snapshot: StoryCompilerSnapshot,
  target: StoryChangeTarget,
  findings: readonly StoryFinding[] = [],
  limit = 2_500,
): StoryUsage[] {
  const usages: StoryUsage[] = [];
  const context = snapshot.continuity;
  const query = usageQueryIndex(snapshot);
  const documents = new Map(context.documents.map((item) => [item.id, item]));
  const entities = new Map(context.entities.map((item) => [item.id, item]));
  const events = new Map<string, {
    readonly id: string;
    readonly title: string;
    readonly documentId: string | null;
  }>();
  for (const item of [...context.events, ...snapshot.timelineEvents]) {
    events.set(item.id, { id: item.id, title: item.title, documentId: item.documentId });
  }
  const eventDocument = (eventId: string | null): string | null =>
    eventId ? events.get(eventId)?.documentId ?? null : null;
  const documentTitle = (id: string | null): string =>
    (id && documents.get(id)?.title) || "Documento sin título";
  const eventTitle = (id: string | null): string =>
    (id && events.get(id)?.title) || "Evento sin título";
  const entityName = (id: string | null): string =>
    (id && entities.get(id)?.name) || "Entidad";

  const add = (
    kind: StoryUsageKind,
    key: string,
    label: string,
    detail: string,
    location: Partial<StorySourceLocation> = {},
    threadId: string | null = null,
  ): void => {
    const completeLocation = { ...EMPTY_LOCATION, ...location };
    usages.push({
      id: stableHash({ target: `${target.kind}:${target.id}`, kind, key }),
      kind,
      label,
      detail,
      documentId: completeLocation.documentId,
      eventId: completeLocation.eventId,
      entityId: completeLocation.entityId,
      threadId,
      location: completeLocation,
    });
  };

  if (target.kind === "ENTITY") {
    for (const mention of query.mentionsByEntity.get(target.id) ?? []) {
      const roles = mention.roles?.length ? mention.roles.join(", ") : "mención";
      add(
        "MANUSCRIPT_MENTION",
        mention.documentId,
        documentTitle(mention.documentId),
        `${roles} · ${mention.excerpts?.length ?? 0} referencia(s) localizada(s)`,
        { documentId: mention.documentId, entityId: target.id },
      );
    }
    for (const event of query.contextEventsByEntity.get(target.id) ?? []) {
      add(
        "EVENT_ROLE",
        event.id,
        event.title,
        `Rol explícito: ${event.roles[target.id]}`,
        { documentId: event.documentId, eventId: event.id, entityId: target.id },
      );
    }
    for (const participation of query.participationsByEntity.get(target.id) ?? []) {
      add(
        "EVENT_PARTICIPATION",
        `${participation.eventId}:${participation.role}`,
        eventTitle(participation.eventId),
        `Participación: ${participation.role || "sin rol"}`,
        {
          documentId: eventDocument(participation.eventId),
          eventId: participation.eventId,
          entityId: target.id,
        },
      );
    }
    for (const state of query.statesByEntity.get(target.id) ?? []) {
      const eventId = state.startsAtEventId;
      add(
        "TIMELINE_STATE",
        state.id,
        `${state.propertyKey}: ${state.subjectName}`,
        state.subjectEntityId === target.id
          ? "Entidad afectada por este estado"
          : `Valor del estado de ${state.subjectName}`,
        { documentId: eventDocument(eventId), eventId, entityId: target.id },
      );
    }
    for (const thread of query.threadsByEntity.get(target.id) ?? []) {
      add(
        "THREAD_MEMBER",
        thread.id,
        thread.name,
        "Miembro explícito del hilo narrativo",
        { entityId: target.id },
        thread.id,
      );
    }
  }

  if (target.kind === "DOCUMENT") {
    for (const mention of query.mentionsByDocument.get(target.id) ?? []) {
      add(
        "MANUSCRIPT_MENTION",
        mention.entityId,
        entityName(mention.entityId),
        mention.roles?.join(", ") || "Mención enlazada",
        { documentId: target.id, entityId: mention.entityId },
      );
    }
    for (const event of [...events.values()].filter((item) => item.documentId === target.id)) {
      add(
        "EVENT_ROLE",
        event.id,
        event.title,
        "Evento anclado a este documento",
        { documentId: target.id, eventId: event.id },
      );
    }
    for (const finding of query.findingsByDocument.get(target.id) ?? []) {
      add(
        "REVIEW_FINDING",
        finding.id,
        finding.title,
        finding.explanation,
        { documentId: target.id },
      );
    }
  }

  if (target.kind === "EVENT") {
    const event = events.get(target.id);
    if (event?.documentId) {
      add(
        "EVENT_ROLE",
        event.documentId,
        documentTitle(event.documentId),
        "Documento que contiene el evento",
        { documentId: event.documentId, eventId: target.id },
      );
    }
    for (const participation of query.participationsByEvent.get(target.id) ?? []) {
      add(
        "EVENT_PARTICIPATION",
        `${participation.entityId}:${participation.role}`,
        entityName(participation.entityId),
        `Participación: ${participation.role || "sin rol"}`,
        { documentId: event?.documentId ?? null, eventId: target.id, entityId: participation.entityId },
      );
    }
    for (const state of query.statesByBoundaryEvent.get(target.id) ?? []) {
      add(
        "TIMELINE_STATE",
        state.id,
        `${state.propertyKey}: ${state.subjectName}`,
        state.startsAtEventId === target.id ? "El estado comienza aquí" : "El estado termina aquí",
        { documentId: event?.documentId ?? null, eventId: target.id, entityId: state.subjectEntityId },
      );
    }
  }

  if (target.kind === "THREAD") {
    const thread = context.threads.find((item) => item.id === target.id);
    for (const entityId of thread?.entityIds ?? []) {
      add(
        "THREAD_MEMBER",
        entityId,
        entityName(entityId),
        "Entidad enlazada al hilo",
        { entityId },
        target.id,
      );
    }
  }

  if (target.kind === "STORY_BEAT") {
    for (const beat of snapshot.plotBeats ?? []) {
      if (beat.id !== target.id && beat.causedByBeatId !== target.id) continue;
      const documentId = beat.documentId ?? eventDocument(beat.timelineEventId);
      add(
        "PLOT_BEAT",
        beat.id,
        beat.description || beat.beatType,
        beat.id === target.id ? "Ubicación del beat" : `Depende mediante ${beat.causalRelation}`,
        { documentId, eventId: beat.timelineEventId },
        beat.storyThreadId,
      );
    }
  }

  if (target.kind === "CANON") {
    for (const contract of snapshot.canonContracts ?? []) {
      if (contract.id !== target.id && contract.contractKey !== target.id) continue;
      if (contract.activeFromEventId) {
        add(
          "CANON_BOUNDARY",
          `${contract.id}:from`,
          eventTitle(contract.activeFromEventId),
          "Inicio de vigencia del contrato",
          { eventId: contract.activeFromEventId, documentId: eventDocument(contract.activeFromEventId) },
        );
      }
      if (contract.activeUntilEventId) {
        add(
          "CANON_BOUNDARY",
          `${contract.id}:until`,
          eventTitle(contract.activeUntilEventId),
          "Fin de vigencia del contrato",
          { eventId: contract.activeUntilEventId, documentId: eventDocument(contract.activeUntilEventId) },
        );
      }
    }
  }

  for (const beat of snapshot.plotBeats ?? []) {
    const matches =
      (target.kind === "DOCUMENT" && (beat.documentId ?? eventDocument(beat.timelineEventId)) === target.id) ||
      (target.kind === "EVENT" && beat.timelineEventId === target.id) ||
      (target.kind === "THREAD" && beat.storyThreadId === target.id);
    if (!matches) continue;
    add(
      "PLOT_BEAT",
      beat.id,
      beat.description || beat.beatType,
      `${beat.beatType} · ${beat.causalRelation}`,
      { documentId: beat.documentId ?? eventDocument(beat.timelineEventId), eventId: beat.timelineEventId },
      beat.storyThreadId,
    );
  }

  for (const finding of findings) {
    const matches =
      (target.kind === "ENTITY" && finding.entities.includes(target.id)) ||
      (target.kind === "DOCUMENT" && finding.chapterId === target.id) ||
      finding.sourceLocations.some((location) =>
        (target.kind === "EVENT" && location.eventId === target.id) ||
        (target.kind === "STORY_BEAT" && location.sceneId === target.id),
      );
    if (!matches) continue;
    add(
      "COMPILER_FINDING",
      finding.fingerprint,
      finding.title,
      `${finding.severity} · ${finding.status}`,
      finding.sourceLocations[0] ?? {
        documentId: finding.chapterId,
        entityId: target.kind === "ENTITY" ? target.id : null,
      },
    );
  }

  return deduplicateUsages(usages).sort(
    (left, right) =>
      (documentOrder(snapshot, left.documentId) - documentOrder(snapshot, right.documentId)) ||
      left.kind.localeCompare(right.kind) ||
      left.label.localeCompare(right.label, "es"),
  ).slice(0, Math.max(1, limit));
}

function usageQueryIndex(snapshot: StoryCompilerSnapshot): StoryUsageQueryIndex {
  const cached = USAGE_INDEX.get(snapshot);
  if (cached) return cached;
  const mentionsByEntity = new Map<string, StoryCompilerSnapshot['continuity']['mentions'][number][]>();
  const mentionsByDocument = new Map<string, StoryCompilerSnapshot['continuity']['mentions'][number][]>();
  const contextEventsByEntity = new Map<string, StoryCompilerSnapshot['continuity']['events'][number][]>();
  const participationsByEntity = new Map<string, StoryCompilerSnapshot['timelineParticipations'][number][]>();
  const participationsByEvent = new Map<string, StoryCompilerSnapshot['timelineParticipations'][number][]>();
  const statesByEntity = new Map<string, StoryCompilerSnapshot['timelineStates'][number][]>();
  const statesByBoundaryEvent = new Map<string, StoryCompilerSnapshot['timelineStates'][number][]>();
  const threadsByEntity = new Map<string, StoryCompilerSnapshot['continuity']['threads'][number][]>();
  const findingsByDocument = new Map<string, StoryCompilerSnapshot['narrativeFindings'][number][]>();
  for (const mention of snapshot.continuity.mentions) {
    append(mentionsByEntity, mention.entityId, mention);
    append(mentionsByDocument, mention.documentId, mention);
  }
  for (const event of snapshot.continuity.events) {
    for (const entityId of Object.keys(event.roles)) append(contextEventsByEntity, entityId, event);
  }
  for (const participation of snapshot.timelineParticipations) {
    append(participationsByEntity, participation.entityId, participation);
    append(participationsByEvent, participation.eventId, participation);
  }
  for (const state of snapshot.timelineStates) {
    append(statesByEntity, state.subjectEntityId, state);
    if (state.valueEntityId && state.valueEntityId !== state.subjectEntityId)
      append(statesByEntity, state.valueEntityId, state);
    if (state.startsAtEventId) append(statesByBoundaryEvent, state.startsAtEventId, state);
    if (state.endsAtEventId && state.endsAtEventId !== state.startsAtEventId)
      append(statesByBoundaryEvent, state.endsAtEventId, state);
  }
  for (const thread of snapshot.continuity.threads)
    for (const entityId of thread.entityIds) append(threadsByEntity, entityId, thread);
  for (const finding of snapshot.narrativeFindings)
    append(findingsByDocument, finding.documentId, finding);
  const built = {
    mentionsByEntity, mentionsByDocument, contextEventsByEntity,
    participationsByEntity, participationsByEvent, statesByEntity,
    statesByBoundaryEvent, threadsByEntity, findingsByDocument,
  };
  USAGE_INDEX.set(snapshot, built);
  return built;
}

function append<T>(index: Map<string, T[]>, key: string, value: T): void {
  const values = index.get(key);
  if (values) values.push(value);
  else index.set(key, [value]);
}

export function analyzeStoryChangeImpact(
  snapshot: StoryCompilerSnapshot,
  target: StoryChangeTarget,
  findings: readonly StoryFinding[] = [],
): StoryImpactReport {
  const dirtyNode = targetToDirtyNode(snapshot, target);
  const plan = planStoryAnalysis(
    projectIdOf(snapshot),
    snapshot.continuity,
    STORY_COMPILER_RULES,
    [dirtyNode],
    true,
  );
  const usages = findStoryUsages(snapshot, target, findings);
  const directDocuments = new Set(usages.map((item) => item.documentId).filter(present));
  const directEntities = new Set(usages.map((item) => item.entityId).filter(present));
  const propagation: StoryImpactNode[] = [
    {
      id: `${target.kind}:${target.id}`,
      kind: dirtyNode.kind,
      label: target.label,
      level: "DIRECT",
      reason: "Elemento que se propone cambiar",
      documentId: dirtyNode.documentId ?? null,
      entityId: dirtyNode.entityId ?? null,
    },
  ];
  for (const documentId of new Set([
    ...plan.affectedDocumentIds,
    ...plan.downstreamDocumentIds,
  ])) {
    if (dirtyNode.kind === "DOCUMENT" && dirtyNode.id === documentId) continue;
    const downstream = plan.downstreamDocumentIds.includes(documentId) && !directDocuments.has(documentId);
    propagation.push({
      id: `DOCUMENT:${documentId}`,
      kind: "DOCUMENT",
      label: snapshot.continuity.documents.find((item) => item.id === documentId)?.title ?? "Documento",
      level: downstream ? "DOWNSTREAM" : "DEPENDENT",
      reason: downstream
        ? "Aparece después del primer cambio y puede heredar estado narrativo"
        : "Comparte una referencia estructurada con el elemento",
      documentId,
      entityId: null,
    });
  }
  for (const entityId of plan.affectedEntityIds) {
    if (dirtyNode.kind === "ENTITY" && dirtyNode.id === entityId) continue;
    propagation.push({
      id: `ENTITY:${entityId}`,
      kind: "ENTITY",
      label: snapshot.continuity.entities.find((item) => item.id === entityId)?.name ?? "Entidad",
      level: directEntities.has(entityId) ? "DEPENDENT" : "DOWNSTREAM",
      reason: "Comparte documento, evento o hilo con el elemento",
      documentId: null,
      entityId,
    });
  }
  const ordered = deduplicateImpact(propagation).sort(
    (left, right) => impactRank(left.level) - impactRank(right.level) || left.label.localeCompare(right.label, "es"),
  );
  const coverageKeys = [
    "continuity", "timeline", "revision", "knowledge", "aliases",
    "pov", "canon", "causal", "plot", "promises",
  ] as const;
  const coverage = coverageKeys.every((key) => snapshot.coverage[key] === true)
    ? "FULL"
    : "PARTIAL";
  return {
    target,
    usages,
    propagation: ordered,
    affectedRuleIds: plan.affectedRuleIds,
    affectedDocumentIds: plan.affectedDocumentIds,
    affectedEntityIds: plan.affectedEntityIds,
    downstreamDocumentIds: plan.downstreamDocumentIds,
    coverage,
    fingerprint: stableHash({
      target,
      usages: usages.map((item) => item.id),
      propagation: ordered.map((item) => `${item.id}:${item.level}`),
      rules: plan.affectedRuleIds,
    }),
  };
}

export function compareStoryBuilds(
  current: StoryCompilerBuild,
  baseline: StoryCompilerRunRecord | null,
): StoryBuildComparison | null {
  if (!baseline) return null;
  const nodeChanges = compareNodes(
    current.manifest.nodeFingerprints,
    baseline.manifest.nodeFingerprints,
  );
  const ruleChanges = compareRules(
    current.manifest.ruleVersions,
    baseline.manifest.ruleVersions,
  );
  const newFindings = current.newFindings.map(findingSummary);
  const resolvedFindings = current.resolvedFindings.map(findingSummary);
  const severityRank = { ERROR: 4, WARNING: 3, RISK: 2, INFO: 1 } as const;
  const highestNewSeverity = newFindings
    .map((item) => item.severity)
    .sort((left, right) => severityRank[right] - severityRank[left])[0] ?? null;
  const summaryDelta = {
    errors: current.summary.errors - baseline.summary.errors,
    warnings: current.summary.warnings - baseline.summary.warnings,
    risks: current.summary.risks - baseline.summary.risks,
    information: current.summary.information - baseline.summary.information,
  };
  return {
    baselineRunId: baseline.id,
    baselineCreatedAt: baseline.createdAt,
    currentState: current.summary.state,
    baselineState: baseline.summary.state,
    stateChanged: current.summary.state !== baseline.summary.state,
    summaryDelta,
    nodeChanges,
    ruleChanges,
    newFindings,
    resolvedFindings,
    highestNewSeverity,
    fingerprint: stableHash({
      baseline: baseline.manifest.snapshotFingerprint,
      current: current.manifest.snapshotFingerprint,
      summaryDelta,
      nodeChanges,
      ruleChanges,
    }),
  };
}

function targetToDirtyNode(
  snapshot: StoryCompilerSnapshot,
  target: StoryChangeTarget,
): StoryDirtyNode {
  const projectId = projectIdOf(snapshot);
  if (target.kind === "DOCUMENT") {
    return { kind: "DOCUMENT", id: target.id, projectId, documentId: target.id };
  }
  if (target.kind === "ENTITY") {
    return { kind: "ENTITY", id: target.id, projectId, entityId: target.id };
  }
  if (target.kind === "EVENT") {
    const documentId = snapshot.timelineEvents.find((item) => item.id === target.id)?.documentId
      ?? snapshot.continuity.events.find((item) => item.id === target.id)?.documentId
      ?? null;
    return { kind: "EVENT", id: target.id, projectId, documentId };
  }
  if (target.kind === "THREAD") return { kind: "THREAD", id: target.id, projectId };
  if (target.kind === "STORY_BEAT") {
    const beat = snapshot.plotBeats?.find((item) => item.id === target.id);
    return { kind: "STORY_BEAT", id: target.id, projectId, documentId: beat?.documentId ?? null };
  }
  return { kind: "CANON", id: target.id, projectId };
}

function projectIdOf(snapshot: StoryCompilerSnapshot): string {
  return snapshot.timelineEvents[0]?.projectId
    ?? snapshot.timelineStates[0]?.projectId
    ?? snapshot.plotThreads?.[0]?.projectId
    ?? snapshot.canonContracts?.[0]?.projectId
    ?? "project";
}

function compareNodes(
  current: readonly StorySnapshotNodeFingerprint[],
  baseline: readonly StorySnapshotNodeFingerprint[],
): StoryBuildNodeChange[] {
  const currentByKey = new Map(current.map((item) => [nodeKey(item), item]));
  const baselineByKey = new Map(baseline.map((item) => [nodeKey(item), item]));
  const changes: StoryBuildNodeChange[] = [];
  for (const key of new Set([...currentByKey.keys(), ...baselineByKey.keys()])) {
    const after = currentByKey.get(key);
    const before = baselineByKey.get(key);
    if (after?.fingerprint === before?.fingerprint) continue;
    const item = after ?? before!;
    changes.push({
      key,
      kind: item.kind,
      id: item.id,
      change: !before ? "ADDED" : !after ? "REMOVED" : "MODIFIED",
      documentId: item.documentId,
      entityId: item.entityId,
    });
  }
  return changes.sort((left, right) => left.key.localeCompare(right.key));
}

function compareRules(
  current: Readonly<Record<string, string>>,
  baseline: Readonly<Record<string, string>>,
): StoryBuildRuleChange[] {
  const changes: StoryBuildRuleChange[] = [];
  for (const ruleId of new Set([...Object.keys(current), ...Object.keys(baseline)])) {
    const afterVersion = current[ruleId] ?? null;
    const beforeVersion = baseline[ruleId] ?? null;
    if (afterVersion === beforeVersion) continue;
    changes.push({
      ruleId,
      change: beforeVersion === null ? "ADDED" : afterVersion === null ? "REMOVED" : "MODIFIED",
      beforeVersion,
      afterVersion,
    });
  }
  return changes.sort((left, right) => left.ruleId.localeCompare(right.ruleId));
}

function findingSummary(finding: StoryFinding) {
  return {
    fingerprint: finding.fingerprint,
    title: finding.title,
    severity: finding.severity,
    chapterId: finding.chapterId,
  };
}

function nodeKey(node: Pick<StorySnapshotNodeFingerprint, "kind" | "id">): string {
  return `${node.kind}:${node.id}`;
}

function documentOrder(snapshot: StoryCompilerSnapshot, documentId: string | null): number {
  if (!documentId) return Number.MAX_SAFE_INTEGER;
  return snapshot.continuity.documents.find((item) => item.id === documentId)?.order
    ?? Number.MAX_SAFE_INTEGER;
}

function deduplicateUsages(items: readonly StoryUsage[]): StoryUsage[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

function deduplicateImpact(items: readonly StoryImpactNode[]): StoryImpactNode[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

function impactRank(level: StoryImpactNode["level"]): number {
  return { DIRECT: 0, DEPENDENT: 1, DOWNSTREAM: 2 }[level];
}

function present<T>(value: T | null): value is T {
  return value !== null;
}
