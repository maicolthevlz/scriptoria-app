import {
  StoryCanonContract,
  StoryCanonSeverity,
} from "../../domains/story-compiler/story-intelligence.models";

export interface CreateStoryCanonVersionInput {
  readonly projectId: string;
  readonly contractKey: string;
  readonly title: string;
  readonly description: string;
  readonly condition: Readonly<Record<string, unknown>>;
  readonly constraint: Readonly<Record<string, unknown>>;
  readonly severity: StoryCanonSeverity;
  readonly scope: Readonly<Record<string, unknown>>;
  readonly activeFromEventId: string | null;
  readonly activeUntilEventId: string | null;
  readonly exceptions: readonly string[];
}

export abstract class StoryCanonRepository {
  abstract list(projectId: string): Promise<StoryCanonContract[]>;
  abstract createVersion(
    input: CreateStoryCanonVersionInput,
  ): Promise<StoryCanonContract>;
  abstract setEnabled(
    projectId: string,
    contractId: string,
    enabled: boolean,
  ): Promise<void>;
}
