import { Injectable } from '@angular/core';

import { compileStoryFoundation } from './story-compiler.engine';
import { StoryCompilerBuild } from './story-compiler.models';
import {
  SerializableStoryCompilerInput,
  StoryCompilerWorkerRequest,
  StoryCompilerWorkerResponse,
} from './story-compiler.worker.protocol';

export const STORY_COMPILER_WORKER_THRESHOLD = 4_000;
export const STORY_COMPILER_MAIN_THREAD_FALLBACK_LIMIT = 12_000;
export const STORY_COMPILER_WORKER_TIMEOUT_MS = 20_000;

export interface StoryCompilerWorkerTiming {
  readonly postMessageMs: number;
  readonly roundTripMs: number;
  readonly workerCompileMs: number;
  /** Round trip minus pure worker compile; includes structured clone/startup. */
  readonly transportAndStartupMs: number;
}

export interface StoryCompilerExecutorOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export interface StoryCompilerExecutorResult {
  readonly build: StoryCompilerBuild;
  readonly executionTarget: 'MAIN_THREAD' | 'WORKER';
  readonly workerFallback: boolean;
  readonly workUnits: number;
  readonly workerTiming: StoryCompilerWorkerTiming | null;
}

export class StoryCompilerAbortError extends Error {
  constructor() {
    super('story_compiler_aborted');
    this.name = 'StoryCompilerAbortError';
  }
}

export class StoryCompilerWorkerUnavailableError extends Error {
  constructor(readonly workUnits: number, cause?: unknown) {
    super('story_compiler_worker_unavailable', { cause });
    this.name = 'StoryCompilerWorkerUnavailableError';
  }
}

/**
 * Estimate graph work without serialising the snapshot a second time.
 * The weights favour timeline/state nodes because they fan out downstream.
 */
export function storyCompilerWorkUnits(input: SerializableStoryCompilerInput): number {
  const snapshot = input.snapshot;
  const context = snapshot?.continuity ?? input.context;
  return context.documents.length * 8
    + context.entities.length * 2
    + context.mentions.length
    + context.events.length * 4
    + context.threads.length * 3
    + (snapshot?.timelineEvents.length ?? 0) * 4
    + (snapshot?.timelineStates.length ?? 0) * 3
    + (snapshot?.timelineParticipations.length ?? 0) * 2
    + (snapshot?.plotThreads?.length ?? 0) * 3
    + (snapshot?.plotBeats?.length ?? 0) * 4
    + (snapshot?.canonContracts?.length ?? 0) * 4
    + (snapshot?.narrativeUnits?.length ?? 0) * 2
    + (snapshot?.narrativeFindings.length ?? input.narrativeFindings?.length ?? 0) * 2;
}

export function shouldCompileInWorker(
  input: SerializableStoryCompilerInput,
  workerAvailable = typeof Worker !== 'undefined',
): boolean {
  return workerAvailable && storyCompilerWorkUnits(input) >= STORY_COMPILER_WORKER_THRESHOLD;
}

@Injectable({ providedIn: 'root' })
export class StoryCompilerExecutor {
  async execute(
    input: SerializableStoryCompilerInput,
    options: StoryCompilerExecutorOptions = {},
  ): Promise<StoryCompilerExecutorResult> {
    const workUnits = storyCompilerWorkUnits(input);
    throwIfAborted(options.signal);
    if (workUnits < STORY_COMPILER_WORKER_THRESHOLD) {
      return {
        build: compileStoryFoundation(input),
        executionTarget: 'MAIN_THREAD',
        workerFallback: false,
        workUnits,
        workerTiming: null,
      };
    }

    try {
      if (typeof Worker === 'undefined') throw new Error('story_compiler_worker_unavailable');
      const workerResult = await runStoryCompilerWorker(input, options);
      return {
        build: workerResult.build,
        executionTarget: 'WORKER',
        workerFallback: false,
        workUnits,
        workerTiming: workerResult.timing,
      };
    } catch (error) {
      if (isStoryCompilerAbort(error)) throw error;
      // A bounded fallback supports old WebViews without freezing the editor.
      // Large inputs fail explicitly and can be retried when worker capacity is
      // available instead of blocking the main thread for an unbounded period.
      if (workUnits > STORY_COMPILER_MAIN_THREAD_FALLBACK_LIMIT)
        throw new StoryCompilerWorkerUnavailableError(workUnits, error);
      throwIfAborted(options.signal);
      return {
        build: compileStoryFoundation(input),
        executionTarget: 'MAIN_THREAD',
        workerFallback: true,
        workUnits,
        workerTiming: null,
      };
    }
  }
}

function runStoryCompilerWorker(
  input: SerializableStoryCompilerInput,
  options: StoryCompilerExecutorOptions,
): Promise<{ build: StoryCompilerBuild; timing: StoryCompilerWorkerTiming }> {
  return new Promise((resolve, reject) => {
    throwIfAborted(options.signal);
    const worker = new Worker(new URL('./story-compiler.worker', import.meta.url), {
      type: 'module',
      name: 'scriptoria-story-compiler',
    });
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    const roundTripStartedAt = monotonicNow();
    let finished = false;
    const timeout = setTimeout(() => {
      finish();
      reject(new Error('story_compiler_worker_timeout'));
    }, options.timeoutMs ?? STORY_COMPILER_WORKER_TIMEOUT_MS);

    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', abort);
      worker.terminate();
    };
    const abort = () => {
      finish();
      reject(new StoryCompilerAbortError());
    };
    options.signal?.addEventListener('abort', abort, { once: true });
    worker.onerror = () => {
      finish();
      reject(new Error('story_compiler_worker_error'));
    };
    worker.onmessage = ({ data }: MessageEvent<StoryCompilerWorkerResponse>) => {
      if (data.id !== id) return;
      finish();
      if (data.ok) {
        const roundTripMs = elapsed(roundTripStartedAt);
        resolve({
          build: data.build,
          timing: {
            postMessageMs,
            roundTripMs,
            workerCompileMs: data.workerCompileMs,
            transportAndStartupMs: Math.max(0, roundTripMs - data.workerCompileMs),
          },
        });
      }
      else reject(new Error(data.error));
    };

    const request: StoryCompilerWorkerRequest = { id, input };
    const postStartedAt = monotonicNow();
    let postMessageMs = 0;
    try {
      worker.postMessage(request);
      postMessageMs = elapsed(postStartedAt);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}

export function isStoryCompilerAbort(error: unknown): error is StoryCompilerAbortError {
  return error instanceof StoryCompilerAbortError
    || (error instanceof Error && error.name === 'AbortError');
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new StoryCompilerAbortError();
}

function monotonicNow(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

function elapsed(startedAt: number): number {
  return Math.round((monotonicNow() - startedAt) * 100) / 100;
}
