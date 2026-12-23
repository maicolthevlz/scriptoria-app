import { ContinuityContext } from "../continuity/continuity.models";
import {
  StoryDataDependency,
  StoryDependencyIndexManifest,
  StoryDirtyNode,
  StoryDirtyNodeKind,
  StoryIncrementalPlan,
  StoryRuleDefinition,
  StorySnapshotNodeFingerprint,
} from "./story-compiler.models";
import { StoryCompilerSnapshot } from "./story-compiler.snapshot";
import { stableHash } from "./story-fingerprint";

export type StoryDependencyIndex = StoryDependencyIndexManifest;

export function buildStoryDependencyIndex(
  context: ContinuityContext,
): StoryDependencyIndex {
  const documentOrder = new Map(
    context.documents.map((document) => [document.id, document.order]),
  );
  const entitiesByDocument = new Map<string, Set<string>>();
  const documentsByEntity = new Map<string, Set<string>>();
  for (const mention of context.mentions) {
    add(entitiesByDocument, mention.documentId, mention.entityId);
    add(documentsByEntity, mention.entityId, mention.documentId);
  }
  const eventDocuments = new Map<string, string>();
  const eventEntities = new Map<string, Set<string>>();
  for (const event of context.events) {
    if (event.documentId) eventDocuments.set(event.id, event.documentId);
    for (const entityId of Object.keys(event.roles))
      add(eventEntities, event.id, entityId);
  }
  const threadEntities = new Map(
    context.threads.map((thread) => [thread.id, new Set(thread.entityIds)]),
  );
  return {
    documentOrder: recordFromMap(documentOrder),
    entitiesByDocument: setRecordFromMap(entitiesByDocument),
    documentsByEntity: setRecordFromMap(documentsByEntity),
    eventDocuments: recordFromMap(eventDocuments),
    eventEntities: setRecordFromMap(eventEntities),
    threadEntities: setRecordFromMap(threadEntities),
  };
}

export function planStoryAnalysis(
  projectId: string,
  context: ContinuityContext,
  rules: readonly StoryRuleDefinition[],
  dirtyNodes: readonly StoryDirtyNode[] = [],
  hasPreviousBuild = false,
  reusableIndex?: StoryDependencyIndex,
): StoryIncrementalPlan {
  const index = reusableIndex ?? buildStoryDependencyIndex(context);
  const normalized = dirtyNodes.filter((node) => node.projectId === projectId);
  const forceFull =
    !hasPreviousBuild ||
    normalized.some((node) => node.kind === "ENGINE" || node.kind === "RULE");

  const documents = new Set<string>();
  const entities = new Set<string>();
  const dependencies = new Set<StoryDataDependency>();

  for (const node of normalized) {
    if (node.documentId) documents.add(node.documentId);
    if (node.entityId) entities.add(node.entityId);
    collectNodeImpact(node, index, documents, entities, dependencies);
  }

  for (const documentId of [...documents]) {
    for (const entityId of index.entitiesByDocument[documentId] ?? [])
      entities.add(entityId);
  }
  for (const entityId of [...entities]) {
    for (const documentId of index.documentsByEntity[entityId] ?? [])
      documents.add(documentId);
  }

  const needsDownstream = normalized.some(node =>
    node.kind === "DOCUMENT" || node.kind === "ENTITY" || node.kind === "EVENT"
      || node.kind === "TIMELINE_STATE" || node.kind === "TIMELINE_PARTICIPATION"
      || node.kind === "KNOWLEDGE" || node.kind === "STORY_BEAT"
      || node.kind === "PROMISE" || node.kind === "CANON");
  const firstOrder = needsDownstream ? Math.min(
    ...[...documents]
      .map((id) => index.documentOrder[id])
      .filter((order): order is number => order !== undefined),
  ) : Number.POSITIVE_INFINITY;
  const downstream = Number.isFinite(firstOrder)
    ? context.documents
        .filter((document) => document.order >= firstOrder)
        .map((document) => document.id)
    : [];

  const affectedRuleIds = forceFull
    ? rules.filter((rule) => rule.enabled).map((rule) => rule.id)
    : rules
        .filter(
          (rule) =>
            rule.enabled &&
            rule.dependencies.some((dependency) =>
              dependencies.has(dependency),
            ),
        )
        .map((rule) => rule.id);

  const payload = {
    projectId,
    dirty: normalized
      .map((node) => ({ kind: node.kind, id: node.id }))
      .sort(sortIdentity),
    affectedRuleIds: [...affectedRuleIds].sort(),
    documents: [...documents].sort(),
    entities: [...entities].sort(),
    downstream: [...downstream].sort(),
  };

  return {
    mode: forceFull ? "FULL" : "INCREMENTAL",
    reason: !hasPreviousBuild
      ? "No existe una compilación anterior compatible."
      : !normalized.length
        ? "El snapshot coincide con la compilación anterior; se reutiliza el resultado."
        : forceFull
          ? "Cambió la versión del motor o del registro de reglas."
          : "Las dependencias afectadas fueron aisladas.",
    dirtyNodes: normalized,
    affectedRuleIds: [...affectedRuleIds].sort(),
    affectedDocumentIds: [...documents].sort(),
    affectedEntityIds: [...entities].sort(),
    downstreamDocumentIds: [...downstream].sort(),
    requiresFullExecution: forceFull,
    fingerprint: stableHash(payload),
  };
}

export function serializeStoryDependencyIndex(
  index: StoryDependencyIndex,
): StoryDependencyIndexManifest {
  return index;
}

export function restoreStoryDependencyIndex(
  manifest: StoryDependencyIndexManifest,
): StoryDependencyIndex {
  return manifest;
}

export function canReuseStoryDependencyIndex(
  manifest: StoryDependencyIndexManifest | undefined,
  dirtyNodesComplete: boolean | undefined,
  dirtyNodes: readonly StoryDirtyNode[],
): manifest is StoryDependencyIndexManifest {
  if (!manifest || !dirtyNodesComplete) return false;
  return !dirtyNodes.some(node =>
    node.kind === "DOCUMENT" || node.kind === "MENTION"
      || node.kind === "EVENT" || node.kind === "THREAD"
      || node.kind === "ENGINE" || node.kind === "RULE");
}

function collectNodeImpact(
  node: StoryDirtyNode,
  index: StoryDependencyIndex,
  documents: Set<string>,
  entities: Set<string>,
  dependencies: Set<StoryDataDependency>,
): void {
  const dependencyByKind: Record<StoryDirtyNodeKind, StoryDataDependency> = {
    DOCUMENT: "DOCUMENTS",
    ENTITY: "ENTITIES",
    MENTION: "MENTIONS",
    EVENT: "EVENTS",
    TIMELINE_STATE: "TIMELINE_STATES",
    TIMELINE_PARTICIPATION: "TIMELINE_PARTICIPATIONS",
    REVISION_FINDING: "REVISION_FINDINGS",
    THREAD: "THREADS",
    STORY_BEAT: "CAUSAL",
    PROMISE: "PROMISES",
    RELATIONSHIP: "RELATIONSHIPS",
    KNOWLEDGE: "KNOWLEDGE",
    POV: "POV",
    CANON: "CANON",
    EXCEPTION: "EXCEPTIONS",
    RULE: "CANON",
    ENGINE: "CANON",
  };
  dependencies.add(dependencyByKind[node.kind]);

  if (node.kind === "DOCUMENT") documents.add(node.id);
  if (node.kind === "ENTITY") entities.add(node.id);
  if (
    node.kind === "TIMELINE_STATE" ||
    node.kind === "TIMELINE_PARTICIPATION"
  ) {
    if (node.entityId) entities.add(node.entityId);
    if (node.documentId) documents.add(node.documentId);
    dependencies.add("EVENTS");
  }
  if (node.kind === "REVISION_FINDING" && node.documentId)
    documents.add(node.documentId);
  if (node.kind === "EVENT") {
    const eventId = node.id.startsWith("timeline:")
      ? node.id.slice("timeline:".length)
      : node.id;
    const documentId = index.eventDocuments[eventId];
    if (documentId) documents.add(documentId);
    for (const entityId of index.eventEntities[eventId] ?? [])
      entities.add(entityId);
  }
  if (node.kind === "THREAD") {
    const threadId = node.id.startsWith("plot:")
      ? node.id.slice("plot:".length)
      : node.id;
    for (const entityId of index.threadEntities[threadId] ?? [])
      entities.add(entityId);
    dependencies.add("CAUSAL");
    dependencies.add("SETUP_PAYOFF");
    dependencies.add("PROMISES");
  }
  if (node.kind === "STORY_BEAT") {
    dependencies.add("THREADS");
    dependencies.add("SETUP_PAYOFF");
    dependencies.add("PROMISES");
    if (node.documentId) documents.add(node.documentId);
  }
}

export function fingerprintStorySnapshot(
  snapshot: StoryCompilerSnapshot,
  onlyDirtyNodes: readonly StoryDirtyNode[] | null = null,
): StorySnapshotNodeFingerprint[] {
  const nodes: StorySnapshotNodeFingerprint[] = [];
  const addNode = (
    kind: StoryDirtyNodeKind,
    id: string,
    value: unknown,
    documentId: string | null = null,
    entityId: string | null = null,
    dependencyValue?: unknown,
  ): void => {
    if (onlyDirtyNodes && !onlyDirtyNodes.some(node =>
      fingerprintMatchesDirtyNode(kind, id, node))) return;
    nodes.push({
      kind,
      id,
      fingerprint: stableHash(value),
      ...(dependencyValue === undefined
        ? {}
        : { dependencyFingerprint: stableHash(dependencyValue) }),
      documentId,
      entityId,
    });
  };
  const context = snapshot.continuity;
  const documentByEventId = new Map<string, string | null>();
  for (const event of context.events)
    documentByEventId.set(event.id, event.documentId);
  for (const event of snapshot.timelineEvents)
    documentByEventId.set(event.id, event.documentId);
  for (const item of context.documents)
    addNode("DOCUMENT", item.id, item, item.id, null, {
      id: item.id,
      title: item.title,
      order: item.order,
      narrativeMode: item.narrativeMode ?? "CANONICAL",
    });
  for (const item of snapshot.narrativeUnits ?? []) {
    addNode("DOCUMENT", `narrative-unit:${item.id}`, item, item.sourceDocumentId);
  }
  for (const item of context.entities)
    addNode("ENTITY", item.id, item, null, item.id);
  for (const item of context.mentions) {
    addNode(
      "MENTION",
      `${item.documentId}:${item.entityId}`,
      item,
      item.documentId,
      item.entityId,
    );
  }
  for (const item of context.events)
    addNode("EVENT", item.id, item, item.documentId);
  for (const item of context.threads) addNode("THREAD", item.id, item);
  for (const item of snapshot.timelineEvents)
    addNode("EVENT", `timeline:${item.id}`, item, item.documentId);
  for (const item of snapshot.timelineStates) {
    addNode(
      item.propertyKey === "KNOWLEDGE" ? "KNOWLEDGE" : "TIMELINE_STATE",
      item.id,
      item,
      item.startsAtEventId ? documentByEventId.get(item.startsAtEventId) ?? null : null,
      item.subjectEntityId,
    );
  }
  for (const item of snapshot.timelineParticipations) {
    addNode(
      "TIMELINE_PARTICIPATION",
      `${item.eventId}:${item.entityId}:${item.role}`,
      item,
      documentByEventId.get(item.eventId) ?? null,
      item.entityId,
    );
  }
  for (const item of snapshot.narrativeFindings) {
    addNode(
      "REVISION_FINDING",
      `${item.documentId}:${item.source}:${item.findingKey}`,
      item,
      item.documentId,
    );
  }
  for (const documentId of snapshot.reviewedDocumentIds) {
    addNode(
      "REVISION_FINDING",
      `reviewed:${documentId}`,
      { reviewed: true },
      documentId,
    );
  }
  addNode("POV", "project-dna", snapshot.projectDna ?? null);
  for (const item of snapshot.plotThreads ?? [])
    addNode("THREAD", `plot:${item.id}`, item);
  for (const item of snapshot.plotBeats ?? []) {
    addNode(
      item.beatType === "PROMISE" ? "PROMISE" : "STORY_BEAT",
      item.id,
      item,
      item.documentId ?? (item.timelineEventId
        ? documentByEventId.get(item.timelineEventId) ?? null
        : null),
    );
  }
  for (const item of snapshot.canonContracts ?? [])
    addNode("CANON", `${item.contractKey}:${item.version}`, item);
  return nodes.sort(sortIdentity);
}

/**
 * Reuses the immutable part of a prior manifest when the caller can prove its
 * change notification is complete. We still walk the snapshot to locate the
 * selected records, but serialize/hash only the affected dependency nodes.
 * The default engine path never calls this optimization and remains defensive
 * against missing notifications.
 */
export function patchStorySnapshotFingerprints(
  snapshot: StoryCompilerSnapshot,
  previous: readonly StorySnapshotNodeFingerprint[],
  dirtyNodes: readonly StoryDirtyNode[],
): StorySnapshotNodeFingerprint[] {
  if (!dirtyNodes.length) return [...previous];
  const projectDirty = dirtyNodes.filter(node =>
    node.kind !== "ENGINE" && node.kind !== "RULE" && node.kind !== "EXCEPTION");
  if (projectDirty.length !== dirtyNodes.length)
    return fingerprintStorySnapshot(snapshot);
  const changed = fingerprintStorySnapshot(snapshot, projectDirty);
  const retained = previous.filter(fingerprint =>
    !projectDirty.some(node => fingerprintMatchesDirtyNode(
      fingerprint.kind,
      fingerprint.id,
      node,
    )));
  return [...retained, ...changed].sort(sortIdentity);
}

export function inferStoryDirtyNodes(
  projectId: string,
  current: readonly StorySnapshotNodeFingerprint[],
  previous: readonly StorySnapshotNodeFingerprint[],
): StoryDirtyNode[] {
  const currentByKey = new Map(current.map((node) => [nodeKey(node), node]));
  const previousByKey = new Map(previous.map((node) => [nodeKey(node), node]));
  const dirty: StoryDirtyNode[] = [];
  for (const key of new Set([
    ...currentByKey.keys(),
    ...previousByKey.keys(),
  ])) {
    const next = currentByKey.get(key);
    const prior = previousByKey.get(key);
    if ((next?.dependencyFingerprint ?? next?.fingerprint)
      === (prior?.dependencyFingerprint ?? prior?.fingerprint)) continue;
    const node = next ?? prior!;
    dirty.push({
      kind: node.kind,
      id: node.id,
      projectId,
      documentId: node.documentId,
      entityId: node.entityId,
    });
  }
  return dirty.sort(sortIdentity);
}

/**
 * UI events are hints, not authority. If the persisted dependency fingerprint
 * is unchanged, rerunning broad rules would only repeat work and can race a
 * newer build. Nodes absent from either manifest remain actionable because a
 * deletion/new source is itself the evidence.
 */
export function retainActionableDirtyNodes(
  explicit: readonly StoryDirtyNode[],
  current: readonly StorySnapshotNodeFingerprint[],
  previous: readonly StorySnapshotNodeFingerprint[],
): StoryDirtyNode[] {
  const currentByKey = new Map(current.map(node => [nodeKey(node), node]));
  const previousByKey = new Map(previous.map(node => [nodeKey(node), node]));
  return explicit.filter(node => {
    if (node.kind === "ENGINE" || node.kind === "RULE" || node.kind === "EXCEPTION")
      return true;
    const key = `${node.kind}:${node.id}`;
    const next = currentByKey.get(key);
    const prior = previousByKey.get(key);
    if (!next || !prior) return true;
    return (next.dependencyFingerprint ?? next.fingerprint)
      !== (prior.dependencyFingerprint ?? prior.fingerprint);
  });
}

function nodeKey(
  node: Pick<StorySnapshotNodeFingerprint, "kind" | "id">,
): string {
  return `${node.kind}:${node.id}`;
}

function fingerprintMatchesDirtyNode(
  kind: StoryDirtyNodeKind,
  id: string,
  dirty: StoryDirtyNode,
): boolean {
  if (kind !== dirty.kind) {
    // A knowledge state is fingerprinted by its semantic dependency kind even
    // when an older producer still labels the row as TIMELINE_STATE.
    if (!(kind === "KNOWLEDGE" && dirty.kind === "TIMELINE_STATE")) return false;
  }
  if (id === dirty.id) return true;
  if (kind === "EVENT")
    return stripPrefix(id, "timeline:") === stripPrefix(dirty.id, "timeline:");
  if (kind === "THREAD")
    return stripPrefix(id, "plot:") === stripPrefix(dirty.id, "plot:");
  return false;
}

function stripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

function recordFromMap<T extends string | number>(
  values: ReadonlyMap<string, T>,
): Record<string, T> {
  return Object.fromEntries([...values.entries()].sort(([left], [right]) =>
    left.localeCompare(right)));
}

function setRecordFromMap(
  values: ReadonlyMap<string, ReadonlySet<string>>,
): Record<string, readonly string[]> {
  return Object.fromEntries([...values.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entries]) => [key, [...entries].sort()]));
}

function add(map: Map<string, Set<string>>, key: string, value: string): void {
  const values = map.get(key) ?? new Set<string>();
  values.add(value);
  map.set(key, values);
}

function sortIdentity(
  left: { kind: string; id: string },
  right: { kind: string; id: string },
): number {
  return left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id);
}
