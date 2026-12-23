import { afterEach, describe, expect, it, vi } from 'vitest';

import { StoryCompilerBackgroundService } from './story-compiler.background.service';
import { StoryCompilerService } from './story-compiler.service';

describe('StoryCompilerBackgroundService', () => {
  afterEach(() => vi.useRealTimers());

  it('debounces editor saves and executes only the last idle request', async () => {
    vi.useFakeTimers();
    const compiler = {
      compile: vi.fn().mockResolvedValue({}),
      compileDeep: vi.fn().mockResolvedValue({}),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
    } as unknown as StoryCompilerService;
    const service = new StoryCompilerBackgroundService(compiler);
    const dirty = [{ kind: 'DOCUMENT' as const, id: 'chapter', projectId: 'project' }];

    service.schedule({ projectId: 'project', dirtyNodes: dirty }, 10);
    service.schedule({ projectId: 'project', dirtyNodes: dirty, deep: true }, 10);
    await vi.runAllTimersAsync();

    expect(compiler.compile).not.toHaveBeenCalled();
    expect(compiler.compileDeep).toHaveBeenCalledOnce();
  });

  it('can cancel pending work when an editor closes', async () => {
    vi.useFakeTimers();
    const compiler = {
      compile: vi.fn().mockResolvedValue({}),
      compileDeep: vi.fn().mockResolvedValue({}),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
    } as unknown as StoryCompilerService;
    const service = new StoryCompilerBackgroundService(compiler);
    service.schedule({ projectId: 'project', dirtyNodes: [] }, 10);
    service.cancel('project');
    await vi.runAllTimersAsync();
    expect(compiler.compile).not.toHaveBeenCalled();
    expect(compiler.cancel).toHaveBeenCalledWith('project');
  });

  it('cancels active compiler resources together with every pending project', () => {
    const compiler = {
      compile: vi.fn().mockResolvedValue({}),
      compileDeep: vi.fn().mockResolvedValue({}),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
    } as unknown as StoryCompilerService;
    const service = new StoryCompilerBackgroundService(compiler);
    service.schedule({ projectId: 'project-a', dirtyNodes: [] }, 10_000);
    service.schedule({ projectId: 'project-b', dirtyNodes: [] }, 10_000);
    service.cancelAll();
    expect(compiler.cancelAll).toHaveBeenCalledOnce();
  });

  it('unions dirty nodes accumulated inside one debounce window', async () => {
    vi.useFakeTimers();
    const compiler = {
      compile: vi.fn().mockResolvedValue({}),
      compileDeep: vi.fn().mockResolvedValue({}),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
    } as unknown as StoryCompilerService;
    const service = new StoryCompilerBackgroundService(compiler);
    service.schedule({
      projectId: 'project',
      dirtyNodes: [{ kind: 'DOCUMENT', id: 'chapter', projectId: 'project' }],
    }, 10);
    service.schedule({
      projectId: 'project',
      dirtyNodes: [{ kind: 'ENTITY', id: 'hero', projectId: 'project' }],
    }, 10);

    await vi.runAllTimersAsync();

    expect(compiler.compile).toHaveBeenCalledWith('project', expect.objectContaining({
      dirtyNodes: [
        expect.objectContaining({ kind: 'DOCUMENT', id: 'chapter' }),
        expect.objectContaining({ kind: 'ENTITY', id: 'hero' }),
      ],
      dirtyNodesComplete: false,
    }));
  });

  it('enables trusted deltas only when every merged producer guarantees completeness', async () => {
    vi.useFakeTimers();
    const compiler = {
      compile: vi.fn().mockResolvedValue({}),
      compileDeep: vi.fn().mockResolvedValue({}),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
    } as unknown as StoryCompilerService;
    const service = new StoryCompilerBackgroundService(compiler);
    service.schedule({
      projectId: 'project',
      dirtyNodes: [{ kind: 'ENTITY', id: 'hero', projectId: 'project' }],
      dirtyNodesComplete: true,
    }, 10);
    await vi.runAllTimersAsync();

    expect(compiler.compile).toHaveBeenCalledWith('project', expect.objectContaining({
      dirtyNodesComplete: true,
    }));
  });

  it('emits only successful current background executions', async () => {
    vi.useFakeTimers();
    const execution = { runId: 'run-current' };
    const compiler = {
      compile: vi.fn().mockResolvedValue(execution),
      compileDeep: vi.fn().mockResolvedValue(execution),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
    } as unknown as StoryCompilerService;
    const service = new StoryCompilerBackgroundService(compiler);
    const completed: unknown[] = [];
    service.completed$.subscribe(value => completed.push(value));

    service.schedule({ projectId: 'project', dirtyNodes: [] }, 10);
    await vi.runAllTimersAsync();

    expect(completed).toEqual([{ projectId: 'project', execution }]);
  });
});
