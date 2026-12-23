import {
  StoryDirtyNodeKind,
  StoryFinding,
  StoryFindingSeverity,
  StorySourceLocation,
} from "./story-compiler.models";

export type StoryChangeTargetKind =
  | "DOCUMENT"
  | "ENTITY"
  | "EVENT"
  | "THREAD"
  | "STORY_BEAT"
  | "CANON";

export interface StoryChangeTarget {
  readonly kind: StoryChangeTargetKind;
  readonly id: string;
  readonly label: string;
}

export type StoryUsageKind =
  | "MANUSCRIPT_MENTION"
  | "EVENT_ROLE"
  | "EVENT_PARTICIPATION"
  | "TIMELINE_STATE"
  | "THREAD_MEMBER"
  | "PLOT_BEAT"
  | "CANON_BOUNDARY"
  | "REVIEW_FINDING"
  | "COMPILER_FINDING";

/** One explicit, navigable use of a structured story node. */
export interface StoryUsage {
  readonly id: string;
  readonly kind: StoryUsageKind;
  readonly label: string;
  readonly detail: string;
  readonly documentId: string | null;
  readonly eventId: string | null;
  readonly entityId: string | null;
  readonly threadId: string | null;
  readonly location: StorySourceLocation;
}

export type StoryImpactLevel = "DIRECT" | "DEPENDENT" | "DOWNSTREAM";

export interface StoryImpactNode {
  readonly id: string;
  readonly kind: StoryDirtyNodeKind;
  readonly label: string;
  readonly level: StoryImpactLevel;
  readonly reason: string;
  readonly documentId: string | null;
  readonly entityId: string | null;
}

export interface StoryImpactReport {
  readonly target: StoryChangeTarget;
  readonly usages: readonly StoryUsage[];
  readonly propagation: readonly StoryImpactNode[];
  readonly affectedRuleIds: readonly string[];
  readonly affectedDocumentIds: readonly string[];
  readonly affectedEntityIds: readonly string[];
  readonly downstreamDocumentIds: readonly string[];
  readonly coverage: "FULL" | "PARTIAL";
  readonly fingerprint: string;
}

export type StoryBuildChangeKind = "ADDED" | "MODIFIED" | "REMOVED";

export interface StoryBuildNodeChange {
  readonly key: string;
  readonly kind: StoryDirtyNodeKind;
  readonly id: string;
  readonly change: StoryBuildChangeKind;
  readonly documentId: string | null;
  readonly entityId: string | null;
}

export interface StoryBuildRuleChange {
  readonly ruleId: string;
  readonly change: StoryBuildChangeKind;
  readonly beforeVersion: string | null;
  readonly afterVersion: string | null;
}

export interface StorySummaryDelta {
  readonly errors: number;
  readonly warnings: number;
  readonly risks: number;
  readonly information: number;
}

export interface StoryBuildComparison {
  readonly baselineRunId: string;
  readonly baselineCreatedAt: string;
  readonly currentState: "PASS" | "WARNING" | "FAIL";
  readonly baselineState: "PASS" | "WARNING" | "FAIL";
  readonly stateChanged: boolean;
  readonly summaryDelta: StorySummaryDelta;
  readonly nodeChanges: readonly StoryBuildNodeChange[];
  readonly ruleChanges: readonly StoryBuildRuleChange[];
  readonly newFindings: readonly Pick<
    StoryFinding,
    "fingerprint" | "title" | "severity" | "chapterId"
  >[];
  readonly resolvedFindings: readonly Pick<
    StoryFinding,
    "fingerprint" | "title" | "severity" | "chapterId"
  >[];
  readonly highestNewSeverity: StoryFindingSeverity | null;
  readonly fingerprint: string;
}
