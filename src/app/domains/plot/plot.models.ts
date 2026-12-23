export type StoryThreadType =
  | "MAIN_PLOT"
  | "SUBPLOT"
  | "CHARACTER_ARC"
  | "MYSTERY"
  | "ROMANCE"
  | "CONFLICT"
  | "QUESTION";
export type StoryThreadStatus =
  "PLANNED" | "ACTIVE" | "PAUSED" | "RESOLVED" | "DROPPED" | "ARCHIVED";
export type StoryBeatType =
  | "SETUP"
  | "SEED"
  | "QUESTION"
  | "CLUE"
  | "CAUSE"
  | "TURN"
  | "REVELATION"
  | "EFFECT"
  | "CONSEQUENCE"
  | "RESOLUTION"
  | "PROMISE"
  | "FULFILLMENT";
export type StoryCausalRelation =
  "CAUSES" | "ENABLES" | "REQUIRES" | "RESULTS_IN";
export type StorySetupStatus = "OPEN" | "PLANNED" | "INTENTIONAL" | "RESOLVED";
export type StoryPromiseStatus = "OPEN" | "PLANNED" | "FULFILLED" | "WAIVED";
export interface StoryThread {
  id: string;
  projectId: string;
  title: string;
  threadType: StoryThreadType;
  description: string | null;
  status: StoryThreadStatus;
  colorToken: string | null;
  position: number;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}
export interface StoryBeat {
  id: string;
  projectId: string;
  storyThreadId: string;
  documentId: string | null;
  timelineEventId: string | null;
  causedByBeatId: string | null;
  causalRelation: StoryCausalRelation;
  beatType: StoryBeatType;
  description: string;
  position: number;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}
export interface StoryThreadEntity {
  entityId: string;
  entityName: string;
  entityType: string;
  role: string;
}
export interface TimelineOption {
  id: string;
  title: string;
  displayDate: string | null;
}
