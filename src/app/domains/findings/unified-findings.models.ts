/**
 * Read-only product projection for findings produced by independent engines.
 * The source engines and their persistence contracts remain authoritative.
 */
export type UnifiedFindingOrigin =
  | 'NARRATIVE_REVIEW'
  | 'CONTINUITY'
  | 'TIMELINE'
  | 'STORY_COMPILER';

export type UnifiedFindingStatus =
  | 'ACTIVE'
  | 'RESOLVED'
  | 'IGNORED'
  | 'ACCEPTED'
  | 'SUPPRESSED';

export type FindingCoverageState =
  | 'ANALYZED_EMPTY'
  | 'ANALYZED_WITH_FINDINGS'
  | 'PARTIAL'
  | 'NOT_ANALYZED'
  | 'STALE'
  | 'FAILED';

export type FindingAnalysisMethod =
  | 'DETERMINISTIC'
  | 'HEURISTIC'
  | 'EXTERNAL_REVIEW'
  | 'AI_ASSISTED'
  | 'UNKNOWN';

export type FindingDataBasis =
  | 'STRUCTURED_DATA'
  | 'ANNOTATION_DEPENDENT'
  | 'AUTHOR_DECLARED'
  | 'MANUSCRIPT_HEURISTIC'
  | 'UNKNOWN';

export interface UnifiedFindingSourceStatus {
  readonly origin: UnifiedFindingOrigin;
  /** Exact legacy lifecycle value. Kept to avoid losing source semantics. */
  readonly value: string;
}

export interface UnifiedFindingEvidence {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly documentId: string | null;
  readonly unitId: string | null;
  readonly eventId: string | null;
  readonly entityId: string | null;
  readonly from: number | null;
  readonly to: number | null;
  /** Hash only; this projection never copies manuscript prose. */
  readonly excerptHash: string | null;
}

export interface UnifiedFinding {
  readonly id: string;
  readonly projectId: string;
  readonly origins: readonly UnifiedFindingOrigin[];
  readonly ruleId: string | null;
  readonly ruleVersion: string | null;
  readonly category: string;
  readonly type: string;
  readonly severity: { readonly value: string; readonly scale: 'REVIEW' | 'COMPILER' };
  readonly status: UnifiedFindingStatus;
  readonly sourceStatuses: readonly UnifiedFindingSourceStatus[];
  readonly documentId: string | null;
  readonly sourceUnitId: string | null;
  readonly unitKind: string | null;
  readonly sourceVersion: number | null;
  readonly sceneId: string | null;
  readonly eventId: string | null;
  readonly entityIds: readonly string[];
  readonly evidence: readonly UnifiedFindingEvidence[];
  readonly uncertainty: {
    readonly method: FindingAnalysisMethod;
    readonly dataBasis: FindingDataBasis;
    /** Engine-provided confidence only; never inferred from source type. */
    readonly confidence: number | null;
  };
  readonly authorDecision: string | null;
  readonly freshness: 'CURRENT' | 'MODIFIED' | 'DELETED' | 'UNAVAILABLE' | 'UNKNOWN';
  readonly lastValidatedAt: string | null;
  /** Present only when an adapter carries a verified link to a legacy record. */
  readonly equivalenceKey: string | null;
}

export interface UnifiedFindingCoverage {
  readonly state: FindingCoverageState;
  readonly analyzedAt: string | null;
  readonly sourceRevision: string | number | null;
  readonly coveredUnits: readonly string[];
  readonly uncoveredUnits: readonly string[];
  readonly limitations: readonly string[];
}

export interface FindingCoverageReport extends UnifiedFindingCoverage {
  readonly projectId: string;
  readonly documentId: string | null;
  readonly engine: UnifiedFindingOrigin;
}
