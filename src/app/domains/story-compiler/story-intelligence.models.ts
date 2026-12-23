import {
  StoryBeat,
  StoryCausalRelation,
  StoryPromiseStatus,
  StorySetupStatus,
  StoryThread,
} from "../plot/plot.models";

export type StoryCanonSeverity = "ERROR" | "WARNING" | "RISK" | "INFO";
export type StoryCanonOutcome = "SATISFIED" | "VIOLATED" | "EXEMPT" | "UNKNOWN";

/** A stable contract key may have many immutable versions over narrative time. */
export interface StoryCanonContract {
  readonly id: string;
  readonly projectId: string;
  readonly contractKey: string;
  readonly version: number;
  readonly title: string;
  readonly description: string;
  readonly condition: Readonly<Record<string, unknown>>;
  readonly constraint: Readonly<Record<string, unknown>>;
  readonly severity: StoryCanonSeverity;
  readonly scope: Readonly<Record<string, unknown>>;
  readonly activeFromEventId: string | null;
  readonly activeUntilEventId: string | null;
  readonly exceptions: readonly string[];
  readonly enabled: boolean;
  readonly supersedesId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Explicit author observation stored on timeline_events.metadata.canonObservations. */
export interface StoryCanonObservation {
  readonly id: string;
  readonly eventId: string;
  readonly contractKey: string;
  readonly expectedVersion: number | null;
  readonly outcome: StoryCanonOutcome;
  readonly reason: string;
  readonly entityIds: readonly string[];
}

export interface StoryCausalEdge {
  readonly sourceBeatId: string;
  readonly targetBeatId: string;
  readonly relation: StoryCausalRelation;
  readonly threadId: string;
}

export interface StorySetupMarker {
  readonly beatId: string;
  readonly threadId: string;
  readonly status: StorySetupStatus;
  readonly payoffBeatId: string | null;
  readonly maxGapDocuments: number;
}

export interface StoryNarrativePromise {
  readonly beatId: string;
  readonly threadId: string;
  readonly status: StoryPromiseStatus;
  readonly deadlineEventId: string | null;
  readonly deadlineSortValue: number | null;
  readonly fulfilledByBeatId: string | null;
}

export interface StoryIntelligenceGraph {
  readonly contracts: readonly StoryCanonContract[];
  readonly observations: readonly StoryCanonObservation[];
  readonly threads: readonly StoryThread[];
  readonly beats: readonly StoryBeat[];
  readonly causalEdges: readonly StoryCausalEdge[];
  readonly setups: readonly StorySetupMarker[];
  readonly promises: readonly StoryNarrativePromise[];
}
