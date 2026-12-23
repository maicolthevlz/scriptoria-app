import { analyzeContinuity } from "../continuity/continuity.engine";
import {
  ContinuityContext,
  ContinuityFindingKind,
} from "../continuity/continuity.models";
import { NarrativeReviewFinding } from "../revision/narrative-review.models";
import {
  ContinuityIssue,
  ContinuityIssueKind,
  detectContinuityIssues,
} from "../timeline/timeline.models";
import {
  adaptContinuityFindings,
  adaptNarrativeReviewFindings,
  adaptTimelineIssues,
  CONTINUITY_RULE_IDS,
  narrativeRuleIdForFinding,
  TIMELINE_RULE_IDS,
} from "./story-compiler.adapters";
import {
  STORY_COMPILER_VERSION,
  StoryBuildSection,
  StoryCompilerBuild,
  StoryCompilerManifest,
  StoryCompilerSummary,
  StoryDirtyNode,
  StoryException,
  StoryFinding,
  StoryFindingCategory,
  StoryFindingDraft,
  StoryFindingSeverity,
  StoryRuleDefinition,
} from "./story-compiler.models";
import {
  StoryCompilerSnapshot,
  legacyStoryCompilerSnapshot,
} from "./story-compiler.snapshot";
import { applyStoryExceptions } from "./story-exceptions";
import { stableHash, stableSerialize } from "./story-fingerprint";
import {
  buildStoryDependencyIndex,
  canReuseStoryDependencyIndex,
  fingerprintStorySnapshot,
  inferStoryDirtyNodes,
  patchStorySnapshotFingerprints,
  planStoryAnalysis,
  retainActionableDirtyNodes,
  restoreStoryDependencyIndex,
  serializeStoryDependencyIndex,
} from "./story-incremental";
import {
  DEFAULT_STORY_RULE_REGISTRY,
  StoryRuleRegistry,
} from "./story-rule-registry";
import { analyzeAdvancedContinuity } from "./story-knowledge";
import { analyzeStoryIntelligence } from "./story-intelligence";
import { addCanonicalNarrativePresence } from "./story-narrative-units";
import {
  buildStoryAnalysisScope,
  StoryAnalysisScope,
  storyFindingTouchesScope,
} from "./story-analysis-scope";

export interface StoryCompilerInput {
  readonly projectId: string;
  readonly context: ContinuityContext;
  readonly snapshot?: StoryCompilerSnapshot;
  /** Compatibility seam used by pure tests and old callers. */
  readonly timelineIssues?: readonly ContinuityIssue[];
  readonly narrativeFindings?: readonly NarrativeReviewFinding[];
  readonly previousFindings?: readonly StoryFinding[];
  readonly previousManifest?: StoryCompilerManifest | null;
  readonly exceptions?: readonly StoryException[];
  readonly dirtyNodes?: readonly StoryDirtyNode[];
  /**
   * Enables manifest patching only for producers that guarantee dirtyNodes is
   * the complete change set since previousManifest. Omit for defensive scans.
   */
  readonly dirtyNodesComplete?: boolean;
  readonly registry?: StoryRuleRegistry;
  /** Injectable clock makes regression and golden tests reproducible. */
  readonly now?: string;
}

const CATEGORIES: readonly StoryFindingCategory[] = [
  "CHARACTER",
  "TIMELINE",
  "KNOWLEDGE",
  "OBJECT",
  "CANON",
  "RELATIONSHIP",
  "PLOT",
  "REFERENCE",
  "STRUCTURE",
  "EDITORIAL",
];

export function compileStoryFoundation(
  input: StoryCompilerInput,
): StoryCompilerBuild {
  const startedAt = monotonicNow();
  const now = normalizedNow(input.now);
  const registry = input.registry ?? DEFAULT_STORY_RULE_REGISTRY;
  const enabledRules = registry.enabled();
  const snapshot = normalizeCompilerInput(input);
  const continuityContext = addCanonicalNarrativePresence(
    input.context,
    snapshot.narrativeUnits ?? [],
    snapshot.timelineEvents,
    input.projectId,
  );
  const previousManifest = compatibleManifest(
    input.previousManifest,
    input.projectId,
    registry,
  );
  const nodeFingerprints = previousManifest && input.dirtyNodesComplete
    ? patchStorySnapshotFingerprints(
        snapshot,
        previousManifest.nodeFingerprints,
        input.dirtyNodes ?? [],
      )
    : fingerprintStorySnapshot(snapshot);
  const inferredDirtyNodes = previousManifest
    ? inferStoryDirtyNodes(
        input.projectId,
        nodeFingerprints,
        previousManifest.nodeFingerprints,
      )
    : [];
  const explicitDirtyNodes = previousManifest
    ? retainActionableDirtyNodes(
        input.dirtyNodes ?? [],
        nodeFingerprints,
        previousManifest.nodeFingerprints,
      )
    : input.dirtyNodes ?? [];
  const executionDirtyNodes = mergeDirtyNodes(
    explicitDirtyNodes,
    inferredDirtyNodes,
  );
  const dependencyIndex = canReuseStoryDependencyIndex(
    previousManifest?.dependencyIndex,
    input.dirtyNodesComplete,
    executionDirtyNodes,
  )
    ? restoreStoryDependencyIndex(previousManifest.dependencyIndex)
    : buildStoryDependencyIndex(continuityContext);
  const executionPlan = planStoryAnalysis(
    input.projectId,
    continuityContext,
    enabledRules,
    executionDirtyNodes,
    Boolean(previousManifest),
    dependencyIndex,
  );
  // Keep every caller hint visible for audit/P0 compatibility while the
  // execution plan only reacts to hints whose dependency fingerprint changed.
  // This prevents autosave/version churn from expanding an incremental build
  // without erasing the evidence that the caller requested invalidation.
  const reportedDirtyNodes = mergeDirtyNodes(
    input.dirtyNodes ?? [],
    inferredDirtyNodes,
  ).filter((node) => node.projectId === input.projectId);
  const plan = {
    ...executionPlan,
    dirtyNodes: reportedDirtyNodes,
  };
  const analysisScope = buildStoryAnalysisScope(
    snapshot,
    continuityContext,
    executionPlan,
  );

  const availableRules = enabledRules.filter((rule) =>
    sourceIsAvailable(rule, snapshot),
  );
  const plannedIds = new Set(plan.affectedRuleIds);
  const executedRules =
    plan.mode === "FULL"
      ? availableRules
      : availableRules.filter((rule) => plannedIds.has(rule.id));
  const executedRuleIds = new Set(executedRules.map((rule) => rule.id));

  const continuityKinds = selectedContinuityKinds(executedRuleIds);
  const timelineKinds = selectedTimelineKinds(executedRuleIds);
  const continuity = continuityKinds.size
    ? analyzeContinuity(continuityContext, undefined, continuityKinds, analysisScope)
    : [];
  const timelineIssues = timelineKinds.size
    ? (input.timelineIssues?.filter((issue) => timelineKinds.has(issue.kind)) ??
      detectContinuityIssues(
        snapshot.timelineEvents,
        snapshot.timelineStates,
        snapshot.timelineParticipations,
        timelineKinds,
        analysisScope,
      ))
    : [];
  const narrativeFindings = (
    input.narrativeFindings ?? snapshot.narrativeFindings
  ).filter((finding) =>
    executedRuleIds.has(narrativeRuleIdForFinding(finding)),
  );
  const advanced = analyzeAdvancedContinuity(
    snapshot,
    registry,
    executedRuleIds,
    analysisScope,
  );
  const intelligence = analyzeStoryIntelligence(
    snapshot,
    registry,
    executedRuleIds,
    analysisScope,
  );
  const drafts = [
    ...adaptContinuityFindings(continuityContext, continuity, registry),
    ...adaptTimelineIssues(timelineIssues, registry),
    ...adaptNarrativeReviewFindings(narrativeFindings, registry),
    ...advanced.findings,
    ...intelligence.findings,
  ].filter((draft) => executedRuleIds.has(draft.ruleId));

  const previous = new Map(
    (input.previousFindings ?? []).map((finding) => [
      finding.fingerprint,
      finding,
    ]),
  );
  const materialized = deduplicateDrafts(drafts, registry).map((draft) =>
    materializeFinding(input.projectId, draft, registry, previous, now),
  );
  const materializedFingerprints = new Set(
    materialized.map((finding) => finding.fingerprint),
  );
  const reviewedDocuments = new Set(snapshot.reviewedDocumentIds);
  const resolvedFindings: StoryFinding[] = [];
  const carriedFindings: StoryFinding[] = [];

  for (const prior of previous.values()) {
    if (
      prior.status === "RESOLVED" ||
      materializedFingerprints.has(prior.fingerprint)
    )
      continue;
    if (prior.status === "ACCEPTED" || prior.status === "IGNORED") {
      carriedFindings.push(prepareCarriedFinding(prior));
      continue;
    }
    if (
      authoritativeForFinding(
        prior,
        executedRuleIds,
        snapshot,
        reviewedDocuments,
        analysisScope,
      )
    ) {
      resolvedFindings.push({
        ...prior,
        status: "RESOLVED",
        regression: "RESOLVED",
        lastDetectedAt: now,
      });
    } else {
      carriedFindings.push(prepareCarriedFinding(prior));
    }
  }

  const chapterOrderById = new Map(
    input.context.documents.map((document) => [document.id, document.order]),
  );
  const findings = applyStoryExceptions(
    [...materialized, ...carriedFindings],
    input.exceptions ?? [],
    { now, chapterOrderById },
  ).sort(byFindingPriority);
  const newFindings = findings.filter(
    (finding) => finding.regression === "NEW",
  );
  const unchangedFindings = findings.filter(
    (finding) => finding.regression === "UNCHANGED",
  );
  const coveredRuleIds = availableRules
    .filter((rule) => ruleHasFullCoverage(rule, snapshot))
    .map((rule) => rule.id);
  const partiallyCoveredRuleIds = availableRules
    .filter(
      (rule) =>
        (rule.source === "REVISION" &&
          !snapshot.coverage.revision &&
          reviewedDocuments.size > 0) ||
        (rule.source === "CONTINUITY" &&
          snapshot.coverage.narrativeUnits === false),
    )
    .map((rule) => rule.id);
  const overallCoverage = buildCoverage(
    enabledRules.length,
    coveredRuleIds.length,
    partiallyCoveredRuleIds.length,
  );
  const summary = summarize(findings, overallCoverage);
  const processedNodes =
    plan.mode === "FULL" ? nodeFingerprints.length : executionDirtyNodes.length;

  return {
    manifest: {
      storyCompilerVersion: STORY_COMPILER_VERSION,
      projectId: input.projectId,
      builtAt: now,
      snapshotFingerprint: stableHash(nodeFingerprints),
      ruleVersions: registry.versions(),
      requestedMode: plan.mode,
      executionMode: plan.mode,
      executedRuleIds: [...executedRuleIds].sort(),
      coveredRuleIds: [...coveredRuleIds].sort(),
      partiallyCoveredRuleIds: [...partiallyCoveredRuleIds].sort(),
      nodeFingerprints,
      dependencyIndex: serializeStoryDependencyIndex(dependencyIndex),
    },
    summary,
    sections: buildSections(
      findings,
      coveredRuleIds,
      partiallyCoveredRuleIds,
      registry,
    ),
    findings,
    resolvedFindings: resolvedFindings.sort(byFindingPriority),
    newFindings,
    unchangedFindings,
    plan,
    metrics: {
      durationMs: Math.max(0, round(monotonicNow() - startedAt)),
      rulesExecuted: executedRuleIds.size,
      rulesReused: Math.max(0, availableRules.length - executedRuleIds.size),
      findingsCreated: newFindings.length,
      findingsResolved: resolvedFindings.length,
      cacheHit: false,
      nodesProcessed: processedNodes,
      incrementalNodesProcessed:
        plan.mode === "INCREMENTAL" ? processedNodes : 0,
      findingsReused:
        carriedFindings.length +
        materialized.filter((item) => item.regression === "UNCHANGED").length,
      // The build only reports coverage. Materializing every active-state map
      // here was O(events * active states) data that was immediately discarded;
      // inspectors build the actual checkpoints on demand.
      worldStateCheckpoints: snapshot.timelineEvents.length,
      reviewedDocuments: reviewedDocuments.size,
      knowledgeFacts: advanced.graph.facts.length,
      knowledgeAssertions: advanced.graph.assertions.length,
      aliasesIndexed: advanced.graph.aliases.reduce(
        (total, entity) => total + entity.aliases.length,
        0,
      ),
      povDocuments: advanced.graph.perspectives.length,
      canonContracts: intelligence.graph.contracts.length,
      causalEdges: intelligence.graph.causalEdges.length,
      setupMarkers: intelligence.graph.setups.length,
      narrativePromises: intelligence.graph.promises.length,
      // Serializing a complete project solely for a timing metric erased much
      // of the incremental gain. Full builds still record the comparable size.
      snapshotBytes: plan.mode === "FULL" ? byteLength(snapshot) : null,
      engineErrors: 0,
    },
  };
}

function normalizeCompilerInput(
  input: StoryCompilerInput,
): StoryCompilerSnapshot {
  if (input.snapshot) return input.snapshot;
  const legacy = legacyStoryCompilerSnapshot(input.context);
  const narrativeFindings = input.narrativeFindings ?? [];
  return {
    ...legacy,
    narrativeFindings,
    reviewedDocumentIds: [
      ...new Set(narrativeFindings.map((finding) => finding.documentId)),
    ],
    coverage: {
      continuity: true,
      timeline: input.timelineIssues !== undefined,
      revision: input.narrativeFindings !== undefined,
    },
    sourceWarning: null,
  };
}

function compatibleManifest(
  manifest: StoryCompilerManifest | null | undefined,
  projectId: string,
  registry: StoryRuleRegistry,
): StoryCompilerManifest | null {
  if (
    !manifest ||
    manifest.projectId !== projectId ||
    manifest.storyCompilerVersion !== STORY_COMPILER_VERSION
  )
    return null;
  return stableSerialize(manifest.ruleVersions) ===
    stableSerialize(registry.versions())
    ? manifest
    : null;
}

function sourceIsAvailable(
  rule: StoryRuleDefinition,
  snapshot: StoryCompilerSnapshot,
): boolean {
  if (rule.source === "CONTINUITY") return snapshot.coverage.continuity;
  if (rule.source === "TIMELINE") return snapshot.coverage.timeline;
  if (rule.source === "REVISION")
    return (
      snapshot.coverage.revision || snapshot.reviewedDocumentIds.length > 0
    );
  if (rule.source === "STORY_COMPILER") {
    if (
      (rule.dependencies.includes("KNOWLEDGE") ||
        rule.dependencies.includes("SECRETS")) &&
      snapshot.coverage.knowledge !== true
    )
      return false;
    if (
      rule.dependencies.includes("ALIASES") &&
      snapshot.coverage.aliases !== true
    )
      return false;
    if (rule.dependencies.includes("POV") && snapshot.coverage.pov !== true)
      return false;
    if (rule.dependencies.includes("CANON") && snapshot.coverage.canon !== true)
      return false;
    if (
      rule.dependencies.includes("CAUSAL") &&
      snapshot.coverage.causal !== true
    )
      return false;
    if (
      rule.dependencies.includes("SETUP_PAYOFF") &&
      snapshot.coverage.plot !== true
    )
      return false;
    if (
      rule.dependencies.includes("PROMISES") &&
      snapshot.coverage.promises !== true
    )
      return false;
    if (
      rule.dependencies.includes("THREADS") &&
      snapshot.coverage.plot !== true
    )
      return false;
  }
  return true;
}

function ruleHasFullCoverage(
  rule: StoryRuleDefinition,
  snapshot: StoryCompilerSnapshot,
): boolean {
  if (rule.source === "REVISION") return snapshot.coverage.revision;
  // Keep existing deterministic checks running, but don't report their format
  // coverage as exhaustive while the additive cross-format source is partial.
  if (rule.source === "CONTINUITY")
    return snapshot.coverage.narrativeUnits !== false;
  if (rule.source !== "STORY_COMPILER") return true;
  if (
    (rule.dependencies.includes("KNOWLEDGE") ||
      rule.dependencies.includes("SECRETS")) &&
    snapshot.coverage.knowledge !== true
  )
    return false;
  if (
    rule.dependencies.includes("ALIASES") &&
    snapshot.coverage.aliases !== true
  )
    return false;
  if (rule.dependencies.includes("POV") && snapshot.coverage.pov !== true)
    return false;
  if (rule.dependencies.includes("CANON") && snapshot.coverage.canon !== true)
    return false;
  if (rule.dependencies.includes("CAUSAL") && snapshot.coverage.causal !== true)
    return false;
  if (
    rule.dependencies.includes("SETUP_PAYOFF") &&
    snapshot.coverage.plot !== true
  )
    return false;
  if (
    rule.dependencies.includes("PROMISES") &&
    snapshot.coverage.promises !== true
  )
    return false;
  if (rule.dependencies.includes("THREADS") && snapshot.coverage.plot !== true)
    return false;
  return true;
}

function selectedContinuityKinds(
  ruleIds: ReadonlySet<string>,
): Set<ContinuityFindingKind> {
  return new Set(
    Object.entries(CONTINUITY_RULE_IDS)
      .filter(([, ruleId]) => ruleIds.has(ruleId))
      .map(([kind]) => kind as ContinuityFindingKind),
  );
}

function selectedTimelineKinds(
  ruleIds: ReadonlySet<string>,
): Set<ContinuityIssueKind> {
  return new Set(
    Object.entries(TIMELINE_RULE_IDS)
      .filter(([, ruleId]) => ruleIds.has(ruleId))
      .map(([kind]) => kind as ContinuityIssueKind),
  );
}

function authoritativeForFinding(
  finding: StoryFinding,
  executedRuleIds: ReadonlySet<string>,
  snapshot: StoryCompilerSnapshot,
  reviewedDocuments: ReadonlySet<string>,
  scope: StoryAnalysisScope | null,
): boolean {
  if (!executedRuleIds.has(finding.ruleId)) return false;
  if (!storyFindingTouchesScope(finding, scope)) return false;
  if (finding.metadata["sourceSystem"] !== "REVISION") return true;
  return (
    snapshot.coverage.revision ||
    Boolean(finding.chapterId && reviewedDocuments.has(finding.chapterId))
  );
}

function prepareCarriedFinding(finding: StoryFinding): StoryFinding {
  if (finding.status !== "SUPPRESSED")
    return { ...finding, regression: "UNCHANGED" };
  const metadata = { ...finding.metadata };
  delete metadata["suppressedByExceptionId"];
  delete metadata["exceptionIntent"];
  delete metadata["exceptionReason"];
  return { ...finding, status: "ACTIVE", regression: "UNCHANGED", metadata };
}

function materializeFinding(
  projectId: string,
  draft: StoryFindingDraft,
  registry: StoryRuleRegistry,
  previous: ReadonlyMap<string, StoryFinding>,
  now: string,
): StoryFinding {
  const definition = registry.require(draft.ruleId);
  const fingerprint = stableHash({
    projectId,
    ruleId: definition.id,
    ruleVersion: definition.version,
    type: draft.type,
    chapterId: draft.chapterId,
    sceneId: draft.sceneId,
    entities: [...draft.entities].sort(),
    evidence: draft.evidence
      .map((item) => ({
        kind: item.kind,
        location: item.location,
        excerptHash: item.excerptHash,
        metadata: item.metadata,
      }))
      .sort((left, right) =>
        stableSerialize(left).localeCompare(stableSerialize(right)),
      ),
  });
  const prior = previous.get(fingerprint);
  const preservedStatus =
    prior && (prior.status === "ACCEPTED" || prior.status === "IGNORED")
      ? prior.status
      : null;
  return {
    ...draft,
    id: `scf_${fingerprint}`,
    projectId,
    ruleVersion: definition.version,
    engineVersion: STORY_COMPILER_VERSION,
    fingerprint,
    status: preservedStatus ?? draft.preferredStatus ?? "ACTIVE",
    regression: prior && prior.status !== "RESOLVED" ? "UNCHANGED" : "NEW",
    firstDetectedAt: prior?.firstDetectedAt ?? now,
    lastDetectedAt: now,
  };
}

function deduplicateDrafts(
  drafts: readonly StoryFindingDraft[],
  registry: StoryRuleRegistry,
): StoryFindingDraft[] {
  const unique = new Map<string, StoryFindingDraft>();
  for (const draft of drafts) {
    const definition = registry.require(draft.ruleId);
    const key = stableHash({
      ruleId: draft.ruleId,
      ruleVersion: definition.version,
      type: draft.type,
      chapterId: draft.chapterId,
      sceneId: draft.sceneId,
      entities: [...draft.entities].sort(),
      evidence: draft.evidence.map((item) => item.id).sort(),
    });
    const current = unique.get(key);
    if (
      !current ||
      severityWeight(draft.severity) < severityWeight(current.severity)
    )
      unique.set(key, draft);
  }
  return [...unique.values()];
}

function summarize(
  findings: readonly StoryFinding[],
  coverage: StoryCompilerSummary["coverage"],
): StoryCompilerSummary {
  const active = findings.filter((finding) => finding.status === "ACTIVE");
  const count = (severity: StoryFindingSeverity) =>
    active.filter((finding) => finding.severity === severity).length;
  const errors = count("ERROR");
  const warnings = count("WARNING");
  const risks = count("RISK");
  return {
    state: errors || warnings || risks || coverage !== "ANALYZED"
      ? errors
        ? "FAIL"
        : "WARNING"
      : "PASS",
    coverage,
    errors,
    warnings,
    risks,
    information: count("INFO"),
    suppressed: findings.filter((finding) => finding.status === "SUPPRESSED")
      .length,
    accepted: findings.filter((finding) => finding.status === "ACCEPTED")
      .length,
    ignored: findings.filter((finding) => finding.status === "IGNORED").length,
  };
}

function buildSections(
  findings: readonly StoryFinding[],
  coveredRuleIds: readonly string[],
  partiallyCoveredRuleIds: readonly string[],
  registry: StoryRuleRegistry,
): StoryBuildSection[] {
  const covered = new Set(coveredRuleIds);
  const partial = new Set(partiallyCoveredRuleIds);
  return CATEGORIES.map((category) => {
    const active = findings.filter(
      (finding) => finding.category === category && finding.status === "ACTIVE",
    );
    const errors = active.filter(
      (finding) => finding.severity === "ERROR",
    ).length;
    const warnings = active.filter(
      (finding) => finding.severity === "WARNING",
    ).length;
    const risks = active.filter(
      (finding) => finding.severity === "RISK",
    ).length;
    const categoryRules = registry
      .list()
      .filter((rule) => rule.category === category);
    const hasFull = categoryRules.some((rule) => covered.has(rule.id));
    const hasPartial = categoryRules.some((rule) => partial.has(rule.id));
    const coverage: StoryBuildSection["coverage"] = hasPartial
      ? "PARTIAL"
      : hasFull
        ? "FULL"
        : "NOT_RUN";
    return {
      category,
      state: errors
        ? "FAIL"
        : warnings || risks
          ? "WARNING"
          : coverage === "PARTIAL"
            ? "PARTIAL"
            : coverage === "FULL"
              ? "PASS"
              : "NOT_RUN",
      coverage,
      errors,
      warnings,
      risks,
      information: active.filter((finding) => finding.severity === "INFO")
        .length,
    };
  });
}

function byteLength(value: unknown): number | null {
  try {
    return new TextEncoder().encode(stableSerialize(value)).byteLength;
  } catch {
    return null;
  }
}
function normalizedNow(value?: string): string {
  if (value && Number.isFinite(Date.parse(value)))
    return new Date(value).toISOString();
  return new Date().toISOString();
}
function monotonicNow(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
function severityWeight(severity: StoryFindingSeverity): number {
  return { ERROR: 0, WARNING: 1, RISK: 2, INFO: 3 }[severity];
}
function byFindingPriority(left: StoryFinding, right: StoryFinding): number {
  return (
    severityWeight(left.severity) - severityWeight(right.severity) ||
    left.title.localeCompare(right.title, "es") ||
    left.fingerprint.localeCompare(right.fingerprint)
  );
}

function mergeDirtyNodes(
  explicit: readonly StoryDirtyNode[],
  inferred: readonly StoryDirtyNode[],
): StoryDirtyNode[] {
  const merged = new Map<string, StoryDirtyNode>();
  for (const node of [...inferred, ...explicit]) {
    const key = `${node.kind}:${node.id}`;
    const current = merged.get(key);
    merged.set(key, {
      ...current,
      ...node,
      documentId: node.documentId ?? current?.documentId,
      entityId: node.entityId ?? current?.entityId,
    });
  }
  return [...merged.values()].sort((left, right) =>
    left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id));
}

function buildCoverage(
  enabledRules: number,
  coveredRules: number,
  partiallyCoveredRules: number,
): StoryCompilerSummary["coverage"] {
  if (enabledRules > 0 && coveredRules === enabledRules) return "ANALYZED";
  if (coveredRules > 0 || partiallyCoveredRules > 0) return "PARTIAL";
  return "NOT_ANALYZED";
}
