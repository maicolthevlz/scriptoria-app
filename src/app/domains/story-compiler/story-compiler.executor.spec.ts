import { afterEach, describe, expect, it, vi } from 'vitest';

import { ContinuityContext } from '../continuity/continuity.models';
import {
  STORY_COMPILER_WORKER_THRESHOLD,
  STORY_COMPILER_MAIN_THREAD_FALLBACK_LIMIT,
  StoryCompilerAbortError,
  StoryCompilerExecutor,
  shouldCompileInWorker,
  storyCompilerWorkUnits,
} from './story-compiler.executor';
import { compileStoryFoundation } from './story-compiler.engine';
import { StoryCompilerWorkerRequest, StoryCompilerWorkerResponse } from './story-compiler.worker.protocol';

const EMPTY: ContinuityContext = {
  documents: [], entities: [], mentions: [], events: [], threads: [],
};

describe('StoryCompilerExecutor', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    RespondingWorker.last = null;
    RespondingWorker.response = () => null;
  });
  it('keeps small reports on the main thread without requiring Worker', async () => {
    const result = await new StoryCompilerExecutor().execute({
      projectId: 'small', context: EMPTY, now: '2026-09-09T00:00:00Z',
    });
    expect(result.executionTarget).toBe('MAIN_THREAD');
    expect(result.workerFallback).toBe(false);
    expect(result.build.summary.state).toBe('WARNING');
  });

  it('routes a sufficiently large graph to a worker when the platform supports it', () => {
    const context: ContinuityContext = {
      ...EMPTY,
      documents: Array.from(
        { length: Math.ceil(STORY_COMPILER_WORKER_THRESHOLD / 8) },
        (_, index) => ({ id: `d${index}`, title: `D ${index}`, order: index, wordCount: 0 }),
      ),
    };
    const input = { projectId: 'large', context };
    expect(storyCompilerWorkUnits(input)).toBeGreaterThanOrEqual(STORY_COMPILER_WORKER_THRESHOLD);
    expect(shouldCompileInWorker(input, true)).toBe(true);
    expect(shouldCompileInWorker(input, false)).toBe(false);
  });

  it('falls back silently when Android WebView cannot create the worker', async () => {
    const context = largeContext();
    vi.stubGlobal('Worker', class {
      constructor() { throw new Error('worker blocked'); }
    });

    const result = await new StoryCompilerExecutor().execute({ projectId: 'large', context });
    expect(result.executionTarget).toBe('MAIN_THREAD');
    expect(result.workerFallback).toBe(true);
    expect(result.build.summary.state).toBe('WARNING');
  });

  it('returns the matching worker result and releases the worker', async () => {
    const context = largeContext();
    const expected = compileStoryFoundation({ projectId: 'large', context });
    RespondingWorker.response = request => ({
      id: request.id,
      ok: true,
      build: expected,
      workerCompileMs: 4,
    });
    vi.stubGlobal('Worker', RespondingWorker);

    const result = await new StoryCompilerExecutor().execute({ projectId: 'large', context });

    expect(result.executionTarget).toBe('WORKER');
    expect(result.workerFallback).toBe(false);
    expect(result.build).toBe(expected);
    expect(result.workerTiming?.workerCompileMs).toBe(4);
    expect(RespondingWorker.last?.terminateCalls).toBe(1);
  });

  it('falls back and releases the worker after a structured worker error', async () => {
    const context = largeContext();
    RespondingWorker.response = request => ({
      id: request.id,
      ok: false,
      error: 'synthetic_worker_error',
      workerCompileMs: 1,
    });
    vi.stubGlobal('Worker', RespondingWorker);

    const result = await new StoryCompilerExecutor().execute({ projectId: 'large', context });

    expect(result.executionTarget).toBe('MAIN_THREAD');
    expect(result.workerFallback).toBe(true);
    expect(result.build.summary.state).toBe('WARNING');
    expect(RespondingWorker.last?.terminateCalls).toBe(1);
  });

  it('falls back and releases the worker after a native worker error event', async () => {
    const context = largeContext();
    vi.stubGlobal('Worker', NativeErrorWorker);

    const result = await new StoryCompilerExecutor().execute({ projectId: 'large', context });

    expect(result.executionTarget).toBe('MAIN_THREAD');
    expect(result.workerFallback).toBe(true);
    expect(result.build.summary.state).toBe('WARNING');
    expect(NativeErrorWorker.last?.terminateCalls).toBe(1);
  });

  it('times out a silent worker, releases it and preserves a usable build', async () => {
    vi.useFakeTimers();
    const context = largeContext();
    RespondingWorker.response = () => null;
    vi.stubGlobal('Worker', RespondingWorker);

    const pending = new StoryCompilerExecutor().execute({ projectId: 'large', context });
    await vi.advanceTimersByTimeAsync(20_000);
    const result = await pending;

    expect(result.executionTarget).toBe('MAIN_THREAD');
    expect(result.workerFallback).toBe(true);
    expect(result.build.summary.state).toBe('WARNING');
    expect(RespondingWorker.last?.terminateCalls).toBe(1);
  });

  it('cancels and releases an active worker without falling back', async () => {
    const controller = new AbortController();
    vi.stubGlobal('Worker', RespondingWorker);
    const pending = new StoryCompilerExecutor().execute(
      { projectId: 'large', context: largeContext() },
      { signal: controller.signal },
    );
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(StoryCompilerAbortError);
    expect(RespondingWorker.last?.terminateCalls).toBe(1);
  });

  it('refuses an unbounded main-thread fallback for very large projects', async () => {
    const documentCount = Math.floor(STORY_COMPILER_MAIN_THREAD_FALLBACK_LIMIT / 8) + 1;
    const context: ContinuityContext = {
      ...EMPTY,
      documents: Array.from({ length: documentCount }, (_, index) => ({
        id: `d${index}`, title: `D ${index}`, order: index, wordCount: 0,
      })),
    };
    vi.stubGlobal('Worker', class {
      constructor() { throw new Error('worker blocked'); }
    });
    await expect(new StoryCompilerExecutor().execute({ projectId: 'huge', context }))
      .rejects.toMatchObject({ name: 'StoryCompilerWorkerUnavailableError' });
  });
});

class RespondingWorker {
  static last: RespondingWorker | null = null;
  static response: (
    request: StoryCompilerWorkerRequest,
  ) => StoryCompilerWorkerResponse | null = () => null;
  onmessage: ((event: MessageEvent<StoryCompilerWorkerResponse>) => void) | null = null;
  onerror: (() => void) | null = null;
  terminateCalls = 0;

  constructor(_url?: unknown, _options?: unknown) {
    RespondingWorker.last = this;
  }

  postMessage(request: StoryCompilerWorkerRequest): void {
    const response = RespondingWorker.response(request);
    if (!response) return;
    queueMicrotask(() => this.onmessage?.({ data: response } as MessageEvent<StoryCompilerWorkerResponse>));
  }

  terminate(): void {
    this.terminateCalls += 1;
  }
}

class NativeErrorWorker extends RespondingWorker {
  override postMessage(_request: StoryCompilerWorkerRequest): void {
    queueMicrotask(() => this.onerror?.());
  }
}

function largeContext(): ContinuityContext {
  return {
    ...EMPTY,
    documents: Array.from({ length: 500 }, (_, index) => ({
      id: `d${index}`, title: `D ${index}`, order: index, wordCount: 0,
    })),
  };
}
