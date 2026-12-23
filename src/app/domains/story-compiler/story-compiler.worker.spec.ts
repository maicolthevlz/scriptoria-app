import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  StoryCompilerWorkerRequest,
  StoryCompilerWorkerResponse,
} from './story-compiler.worker.protocol';

describe('Story Compiler worker entrypoint', () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('registers once and returns structured success and failure responses', async () => {
    let listener: ((event: { data: StoryCompilerWorkerRequest }) => void) | null = null;
    const responses: StoryCompilerWorkerResponse[] = [];
    vi.stubGlobal('addEventListener', vi.fn((event: string, callback: typeof listener) => {
      if (event === 'message') listener = callback;
    }));
    vi.stubGlobal('postMessage', vi.fn((response: StoryCompilerWorkerResponse) => {
      responses.push(response);
    }));

    await import('./story-compiler.worker');
    expect(listener).not.toBeNull();

    listener!({
      data: {
        id: 'success',
        input: {
          projectId: 'worker-project',
          context: { documents: [], entities: [], mentions: [], events: [], threads: [] },
          now: '2026-09-09T00:00:00Z',
        },
      },
    });
    listener!({
      data: {
        id: 'failure',
        input: null as never,
      },
    });

    expect(responses[0]).toMatchObject({ id: 'success', ok: true });
    expect(responses[1]).toMatchObject({ id: 'failure', ok: false });
    expect(responses[1] && !responses[1].ok ? responses[1].error : '').toBeTruthy();
  });
});
