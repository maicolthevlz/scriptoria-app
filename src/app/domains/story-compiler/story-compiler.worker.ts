/// <reference lib="webworker" />

import { compileStoryFoundation } from './story-compiler.engine';
import {
  StoryCompilerWorkerRequest,
  StoryCompilerWorkerResponse,
} from './story-compiler.worker.protocol';

addEventListener('message', ({ data }: MessageEvent<StoryCompilerWorkerRequest>) => {
  const startedAt = performance.now();
  let response: StoryCompilerWorkerResponse;
  try {
    response = {
      id: data.id,
      ok: true,
      build: compileStoryFoundation(data.input),
      workerCompileMs: elapsed(startedAt),
    };
  } catch (error) {
    response = {
      id: data.id,
      ok: false,
      error: error instanceof Error ? error.message : 'story_compiler_worker_failed',
      workerCompileMs: elapsed(startedAt),
    };
  }
  postMessage(response);
});

function elapsed(startedAt: number): number {
  return Math.round((performance.now() - startedAt) * 100) / 100;
}
