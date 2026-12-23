import {
  ContinuityIssue,
  ContinuityProperty,
  ContinuityState,
  TimelineEvent,
  TimelineImportance,
  TimelineParticipation,
} from '../../domains/timeline/timeline.models';
import { StoryNarrativeMode } from '../../domains/continuity/continuity.models';

export interface TimelineListResult {
  items: TimelineEvent[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface CreateTimelineEventInput {
  title: string;
  description: string;
  displayDate: string;
  sortValue: number | null;
  durationValue: number | null;
  durationUnit: string;
  importance: TimelineImportance;
  locationEntityId: string | null;
  narrativeMode?: StoryNarrativeMode;
  metadata?: Record<string,unknown>;
}

export interface CreateContinuityStateInput {
  subjectEntityId: string;
  propertyKey: ContinuityProperty;
  valueEntityId?: string | null;
  valueData?: Record<string, unknown> | null;
  startsAtEventId: string;
  endsAtEventId?: string | null;
  notes?: string;
}

export abstract class TimelineRepository {
  abstract listEvents(projectId: string, search?: string, page?: number): Promise<TimelineListResult>;
  abstract getEvent(projectId: string, eventId: string): Promise<TimelineEvent>;
  abstract createEvent(projectId: string, input: CreateTimelineEventInput): Promise<TimelineEvent>;
  abstract updateEvent(projectId: string, eventId: string, changes: Partial<TimelineEvent>): Promise<TimelineEvent>;
  abstract removeEvent(projectId: string, eventId: string): Promise<void>;
  abstract listParticipations(projectId: string, eventId?: string): Promise<TimelineParticipation[]>;
  abstract addParticipation(
    projectId: string,
    eventId: string,
    entityId: string,
    role: string,
    metadata?: Record<string, unknown>,
  ): Promise<void>;
  abstract removeParticipation(projectId: string, eventId: string, entityId: string, role: string): Promise<void>;
  abstract listStates(projectId: string, eventId?: string): Promise<ContinuityState[]>;
  abstract createState(projectId: string, input: CreateContinuityStateInput): Promise<ContinuityState>;
  abstract removeState(projectId: string, stateId: string): Promise<void>;
  abstract detectIssues(projectId: string): Promise<ContinuityIssue[]>;
}
