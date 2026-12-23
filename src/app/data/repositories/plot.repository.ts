import {
  StoryBeat,
  StoryBeatType,
  StoryCausalRelation,
  StoryThread,
  StoryThreadEntity,
  StoryThreadStatus,
  StoryThreadType,
  TimelineOption,
} from "../../domains/plot/plot.models";
export abstract class PlotRepository {
  abstract list(projectId: string): Promise<StoryThread[]>;
  abstract get(projectId: string, threadId: string): Promise<StoryThread>;
  abstract create(
    projectId: string,
    title: string,
    type: StoryThreadType,
    description: string,
  ): Promise<StoryThread>;
  abstract update(
    projectId: string,
    threadId: string,
    changes: Partial<
      Pick<
        StoryThread,
        "title" | "description" | "status" | "colorToken" | "metadata"
      >
    >,
  ): Promise<StoryThread>;
  abstract remove(projectId: string, threadId: string): Promise<void>;
  abstract listBeats(projectId: string, threadId: string): Promise<StoryBeat[]>;
  abstract createBeat(
    projectId: string,
    threadId: string,
    type: StoryBeatType,
    description: string,
    documentId?: string | null,
    eventId?: string | null,
    causedByBeatId?: string | null,
    causalRelation?: StoryCausalRelation,
    metadata?: Record<string, unknown>,
  ): Promise<StoryBeat>;
  abstract updateBeat(
    projectId: string,
    beatId: string,
    changes: Partial<
      Pick<
        StoryBeat,
        | "beatType"
        | "description"
        | "documentId"
        | "timelineEventId"
        | "causedByBeatId"
        | "causalRelation"
        | "metadata"
      >
    >,
  ): Promise<StoryBeat>;
  abstract reorderBeats(
    projectId: string,
    threadId: string,
    beats: readonly StoryBeat[],
  ): Promise<void>;
  abstract removeBeat(projectId: string, beatId: string): Promise<void>;
  abstract listEntities(
    projectId: string,
    threadId: string,
  ): Promise<StoryThreadEntity[]>;
  abstract linkEntity(
    projectId: string,
    threadId: string,
    entityId: string,
    role: string,
  ): Promise<void>;
  abstract unlinkEntity(
    projectId: string,
    threadId: string,
    entityId: string,
    role: string,
  ): Promise<void>;
  abstract listTimelineOptions(projectId: string): Promise<TimelineOption[]>;
}
