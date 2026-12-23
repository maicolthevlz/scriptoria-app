import { StoryCompilerSnapshot } from '../../domains/story-compiler/story-compiler.snapshot';

/** Read port for the compiler's single bounded project snapshot. */
export abstract class StoryCompilerSourceRepository {
  abstract getSnapshot(projectId: string): Promise<StoryCompilerSnapshot>;
}
