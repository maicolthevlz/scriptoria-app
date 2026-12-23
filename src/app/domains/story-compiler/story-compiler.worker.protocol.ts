import type { StoryCompilerInput } from './story-compiler.engine';
import type { StoryCompilerBuild } from './story-compiler.models';

/** Custom registries contain executable functions and cannot cross a worker boundary. */
export type SerializableStoryCompilerInput = Omit<StoryCompilerInput, 'registry'>;

export interface StoryCompilerWorkerRequest {
  readonly id: string;
  readonly input: SerializableStoryCompilerInput;
}

export type StoryCompilerWorkerResponse =
  | {
      readonly id: string;
      readonly ok: true;
      readonly build: StoryCompilerBuild;
      readonly workerCompileMs: number;
    }
  | {
      readonly id: string;
      readonly ok: false;
      readonly error: string;
      readonly workerCompileMs: number;
    };
