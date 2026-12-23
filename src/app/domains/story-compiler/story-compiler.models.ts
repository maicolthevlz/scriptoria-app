/**
 * Public contract of Scriptoria Story Compiler.
 *
 * These structures are intentionally serializable. They cross the pure engine,
 * Supabase persistence and the UI without carrying repository instances or the
 * manuscript itself.
 */

export const STORY_COMPILER_VERSION = "6.0.1" as const;

export type StoryFindingSeverity = "ERROR" | "WARNING" | "RISK" | "INFO";
export type StoryFindingStatus =
  "ACTIVE" | "RESOLVED" | "IGNORED" | "ACCEPTED" | "SUPPRESSED";
export type StoryFindingCategory =
  | "CHARACTER"
  | "TIMELINE"
  | "KNOWLEDGE"
  | "OBJECT"
  | "CANON"
  | "RELATIONSHIP"
  | "PLOT"
  | "REFERENCE"
  | "STRUCTURE"
  | "EDITORIAL";

export type StoryEvidenceKind =
  | "DOCUMENT"
  | "SCENE"
  | "ENTITY"
  | "EVENT"
  | "THREAD"
  | "FIELD"
  | "FACT"
  | "TEXT_RANGE";

export interface StorySourceLocation {
  readonly documentId: string | null;
  readonly sceneId: string | null;
  readonly eventId: string | null;
  readonly entityId: string | null;
  readonly from: number | null;
  readonly to: number | null;
}

/** Evidence stores a locator and hashes, never a full manuscript fragment. */
export interface StoryEvidence {
  readonly id: string;
  readonly kind: StoryEvidenceKind;
  readonly label: string;
  readonly location: StorySourceLocation;
  readonly excerptHash: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export type StoryRegressionState = "NEW" | "UNCHANGED" | "RESOLVED";

export interface StoryFindingDraft {
  readonly ruleId: string;
  readonly category: StoryFindingCategory;
  readonly type: string;
  readonly severity: StoryFindingSeverity;
  readonly confidence: number;
  readonly title: string;
  readonly message: string;
  readonly chapterId: string | null;
  readonly sceneId: string | null;
  readonly entities: readonly string[];
  readonly evidence: readonly StoryEvidence[];
  readonly sourceLocations: readonly StorySourceLocation[];
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly preferredStatus?: StoryFindingStatus;
}

export interface StoryFinding extends Omit<
  StoryFindingDraft,
  "preferredStatus"
> {
  readonly id: string;
  readonly projectId: string;
  readonly ruleVersion: string;
  readonly engineVersion: string;
  readonly fingerprint: string;
  readonly status: StoryFindingStatus;
  readonly regression: StoryRegressionState;
  readonly firstDetectedAt: string;
  readonly lastDetectedAt: string;
}

export type StoryDataDependency =
  | "DOCUMENTS"
  | "ENTITIES"
  | "MENTIONS"
  | "EVENTS"
  | "TIMELINE_STATES"
  | "TIMELINE_PARTICIPATIONS"
  | "REVISION_FINDINGS"
  | "THREADS"
  | "RELATIONSHIPS"
  | "KNOWLEDGE"
  | "SECRETS"
  | "ALIASES"
  | "POV"
  | "CANON"
  | "CAUSAL"
  | "SETUP_PAYOFF"
  | "PROMISES"
  | "EXCEPTIONS";

export type StoryRuleSource =
  "CONTINUITY" | "TIMELINE" | "REVISION" | "STORY_COMPILER";
export type StoryRuleExecution = "DETERMINISTIC" | "AI_ASSISTED";

export interface StoryRuleDefinition {
  readonly id: string;
  readonly category: StoryFindingCategory;
  readonly version: string;
  readonly description: string;
  readonly defaultSeverity: StoryFindingSeverity;
  readonly defaultConfidence: number;
  readonly enabled: boolean;
  readonly experimental: boolean;
  readonly dependencies: readonly StoryDataDependency[];
  readonly source: StoryRuleSource;
  readonly execution: StoryRuleExecution;
}

export type StoryExceptionScope =
  "FINDING" | "RULE" | "ENTITY" | "PROJECT" | "CONDITION";
export type StoryExceptionIntent =
  | "IGNORE_ONCE"
  | "IGNORE_RULE_FOR_ENTITY"
  | "CREATE_EXCEPTION"
  | "MARK_INTENTIONAL";
export type StoryExceptionField =
  "category" | "type" | "severity" | "chapterId" | "entityId";

export interface StoryExceptionCondition {
  readonly field: StoryExceptionField;
  readonly operator: "EQUALS" | "IN";
  readonly value: string | readonly string[];
}

export interface StoryExceptionBoundary {
  readonly chapterId: string | null;
  readonly chapterOrder: number | null;
  readonly narrativeSortValue: number | null;
}

export interface StoryException {
  readonly id: string;
  readonly projectId: string;
  readonly scope: StoryExceptionScope;
  readonly intent: StoryExceptionIntent;
  readonly ruleId: string | null;
  readonly fingerprint: string | null;
  readonly entityId: string | null;
  readonly condition: StoryExceptionCondition | null;
  readonly validFrom: StoryExceptionBoundary | null;
  readonly validUntil: StoryExceptionBoundary | null;
  readonly activeFrom: string | null;
  readonly activeUntil: string | null;
  readonly reason: string;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type StoryDirtyNodeKind =
  | "DOCUMENT"
  | "ENTITY"
  | "MENTION"
  | "EVENT"
  | "TIMELINE_STATE"
  | "TIMELINE_PARTICIPATION"
  | "REVISION_FINDING"
  | "THREAD"
  | "STORY_BEAT"
  | "PROMISE"
  | "RELATIONSHIP"
  | "KNOWLEDGE"
  | "POV"
  | "CANON"
  | "EXCEPTION"
  | "RULE"
  | "ENGINE";

export interface StoryDirtyNode {
  readonly kind: StoryDirtyNodeKind;
  readonly id: string;
  readonly projectId: string;
  readonly documentId?: string | null;
  readonly entityId?: string | null;
}

export interface StoryIncrementalPlan {
  readonly mode: "FULL" | "INCREMENTAL";
  readonly reason: string;
  readonly dirtyNodes: readonly StoryDirtyNode[];
  readonly affectedRuleIds: readonly string[];
  readonly affectedDocumentIds: readonly string[];
  readonly affectedEntityIds: readonly string[];
  readonly downstreamDocumentIds: readonly string[];
  /** True only when compatibility or missing change information requires every rule. */
  readonly requiresFullExecution: boolean;
  readonly fingerprint: string;
}

/** Hash-only identity used to infer dirty nodes without persisting story prose. */
export interface StorySnapshotNodeFingerprint {
  readonly kind: StoryDirtyNodeKind;
  readonly id: string;
  readonly fingerprint: string;
  /** Hash of fields that can change rule output; audit/history keeps fingerprint. */
  readonly dependencyFingerprint?: string;
  readonly documentId: string | null;
  readonly entityId: string | null;
}

/** Serializable planner index. It stores identifiers only, never manuscript text. */
export interface StoryDependencyIndexManifest {
  readonly documentOrder: Readonly<Record<string, number>>;
  readonly entitiesByDocument: Readonly<Record<string, readonly string[]>>;
  readonly documentsByEntity: Readonly<Record<string, readonly string[]>>;
  readonly eventDocuments: Readonly<Record<string, string>>;
  readonly eventEntities: Readonly<Record<string, readonly string[]>>;
  readonly threadEntities: Readonly<Record<string, readonly string[]>>;
}

export interface StoryCompilerManifest {
  readonly storyCompilerVersion: string;
  readonly projectId: string;
  readonly builtAt: string;
  readonly snapshotFingerprint: string;
  readonly ruleVersions: Readonly<Record<string, string>>;
  readonly requestedMode: "FULL" | "INCREMENTAL";
  readonly executionMode: "FULL" | "INCREMENTAL";
  /** Rules evaluated during this run. */
  readonly executedRuleIds: readonly string[];
  /** Rules whose current project-wide result is authoritative. */
  readonly coveredRuleIds: readonly string[];
  /** Rules with authoritative results for only part of the manuscript. */
  readonly partiallyCoveredRuleIds: readonly string[];
  readonly nodeFingerprints: readonly StorySnapshotNodeFingerprint[];
  /** Reusable ID-only planner index; absent on manifests created before P2.1. */
  readonly dependencyIndex?: StoryDependencyIndexManifest;
}

export interface StoryCompilerMetrics {
  readonly durationMs: number;
  readonly rulesExecuted: number;
  readonly rulesReused: number;
  readonly findingsCreated: number;
  readonly findingsResolved: number;
  readonly cacheHit: boolean;
  readonly nodesProcessed: number;
  readonly incrementalNodesProcessed: number;
  readonly findingsReused: number;
  readonly worldStateCheckpoints: number;
  readonly reviewedDocuments: number;
  readonly knowledgeFacts: number;
  readonly knowledgeAssertions: number;
  readonly aliasesIndexed: number;
  readonly povDocuments: number;
  readonly canonContracts: number;
  readonly causalEdges: number;
  readonly setupMarkers: number;
  readonly narrativePromises: number;
  readonly snapshotBytes: number | null;
  readonly engineErrors: number;
}

export interface StoryBuildSection {
  readonly category: StoryFindingCategory;
  readonly state: "PASS" | "WARNING" | "FAIL" | "PARTIAL" | "NOT_RUN";
  readonly coverage: "FULL" | "PARTIAL" | "NOT_RUN";
  readonly errors: number;
  readonly warnings: number;
  readonly risks: number;
  readonly information: number;
}

export interface StoryCompilerSummary {
  readonly state: "PASS" | "WARNING" | "FAIL";
  /** PASS is only possible when every enabled rule has authoritative coverage. */
  readonly coverage: "ANALYZED" | "PARTIAL" | "NOT_ANALYZED";
  readonly errors: number;
  readonly warnings: number;
  readonly risks: number;
  readonly information: number;
  readonly suppressed: number;
  readonly accepted: number;
  readonly ignored: number;
}

export interface StoryCompilerBuild {
  readonly manifest: StoryCompilerManifest;
  readonly summary: StoryCompilerSummary;
  readonly sections: readonly StoryBuildSection[];
  readonly findings: readonly StoryFinding[];
  readonly resolvedFindings: readonly StoryFinding[];
  readonly newFindings: readonly StoryFinding[];
  readonly unchangedFindings: readonly StoryFinding[];
  readonly plan: StoryIncrementalPlan;
  readonly metrics: StoryCompilerMetrics;
}

/**
 * Historical build metadata. Runs deliberately keep hashes and aggregate
 * results only; manuscript prose never becomes part of build history.
 */
export interface StoryCompilerRunRecord {
  readonly id: string;
  readonly projectId: string;
  /** Database-issued order; null for builds created before P2.2. */
  readonly requestRevision?: number | null;
  readonly createdAt: string;
  readonly manifest: StoryCompilerManifest;
  readonly summary: StoryCompilerSummary;
  readonly metrics: StoryCompilerMetrics;
}
