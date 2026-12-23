import {
  StoryCompilerBuild,
  StoryCompilerManifest,
  StoryCompilerRunRecord,
  StoryException,
  StoryFinding,
} from '../../domains/story-compiler/story-compiler.models';

export interface CreateStoryExceptionInput {
  readonly exception: Omit<StoryException, 'id' | 'createdAt' | 'updatedAt'>;
}

export interface StoryCompilerPersistenceResult {
  readonly runId: string | null;
  readonly stale: boolean;
  readonly duplicate: boolean;
  readonly authoritativeRevision: number;
}

/** Persistence port; the deterministic compiler itself has no database dependency. */
export abstract class StoryCompilerRepository {
  /** Reserves authoritative order in PostgreSQL before expensive compilation. */
  abstract beginBuild(projectId: string): Promise<number>;
  /** Invalidates a still-current ticket. Safe to repeat and to race with persist. */
  abstract cancelBuild(projectId: string, requestRevision: number): Promise<void>;
  abstract getLatestManifest(projectId: string): Promise<StoryCompilerManifest | null>;
  /** Optional for rolling clients; older/local adapters may safely expose no history. */
  listRecentBuilds(_projectId: string, _limit = 10): Promise<StoryCompilerRunRecord[]> {
    return Promise.resolve([]);
  }
  abstract listCurrentFindings(projectId: string): Promise<StoryFinding[]>;
  abstract listExceptions(projectId: string): Promise<StoryException[]>;
  abstract persistBuild(
    build: StoryCompilerBuild,
    requestRevision: number,
  ): Promise<StoryCompilerPersistenceResult>;
  abstract createException(input: CreateStoryExceptionInput): Promise<StoryException>;
  abstract disableException(projectId: string, exceptionId: string): Promise<void>;
}
