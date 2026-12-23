import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

import { scheduleAfterFirstPaint } from '../../core/startup-scheduler';
import { StoryDirtyNode } from './story-compiler.models';
import { StoryCompilerExecution, StoryCompilerService } from './story-compiler.service';

export interface StoryCompilerBackgroundRequest {
  readonly projectId: string;
  readonly dirtyNodes: readonly StoryDirtyNode[];
  /** True only when the producer observed every source mutation in the batch. */
  readonly dirtyNodesComplete?: boolean;
  readonly deep?: boolean;
}

export interface StoryCompilerBackgroundCompletion {
  readonly projectId: string;
  readonly execution: StoryCompilerExecution;
}

/**
 * Debounced idle coordinator for editor-triggered analysis. It deliberately
 * owns no engine or persistence logic; every run still passes through the
 * canonical StoryCompilerService.
 */
@Injectable()
export class StoryCompilerBackgroundService {
  private readonly completion = new Subject<StoryCompilerBackgroundCompletion>();
  /** Successful, current compiler runs only. Aborted/stale runs never emit. */
  readonly completed$ = this.completion.asObservable();
  private readonly pending = new Map<string, {
    readonly request: StoryCompilerBackgroundRequest;
    readonly cancel: () => void;
  }>();

  constructor(private readonly compiler: StoryCompilerService) {}

  schedule(request: StoryCompilerBackgroundRequest, delayMs = 5_000): void {
    const previous = this.pending.get(request.projectId);
    previous?.cancel();
    const merged: StoryCompilerBackgroundRequest = {
      projectId: request.projectId,
      dirtyNodes: mergeDirtyNodes(previous?.request.dirtyNodes ?? [], request.dirtyNodes),
      dirtyNodesComplete:
        (previous ? previous.request.dirtyNodesComplete === true : true)
        && request.dirtyNodesComplete === true,
      deep: previous?.request.deep === true || request.deep === true,
    };
    let cancelIdle: (() => void) | null = null;
    let entry: { readonly request: StoryCompilerBackgroundRequest; readonly cancel: () => void };
    const timer = setTimeout(() => {
      cancelIdle = scheduleAfterFirstPaint(() => {
        if (this.pending.get(request.projectId) === entry)
          this.pending.delete(request.projectId);
        const run = merged.deep
          ? this.compiler.compileDeep(merged.projectId)
          : this.compiler.compile(merged.projectId, {
              force: true,
              dirtyNodes: merged.dirtyNodes,
              dirtyNodesComplete: merged.dirtyNodesComplete,
            });
        void run.then(execution => {
          this.completion.next({ projectId: merged.projectId, execution });
        }).catch(() => {
          // Background analysis is opportunistic. Save/navigation always win.
        });
      });
    }, Math.max(0, delayMs));
    entry = {
      request: merged,
      cancel: () => {
        clearTimeout(timer);
        cancelIdle?.();
      },
    };
    this.pending.set(request.projectId, entry);
  }

  cancel(projectId: string): void {
    this.pending.get(projectId)?.cancel();
    this.pending.delete(projectId);
    this.compiler.cancel(projectId);
  }

  cancelAll(): void {
    for (const entry of this.pending.values()) entry.cancel();
    this.pending.clear();
    this.compiler.cancelAll();
  }
}

function mergeDirtyNodes(
  left: readonly StoryDirtyNode[],
  right: readonly StoryDirtyNode[],
): StoryDirtyNode[] {
  const merged = new Map<string, StoryDirtyNode>();
  for (const node of [...left, ...right])
    merged.set(`${node.kind}:${node.id}`, node);
  return [...merged.values()].sort((first, second) =>
    first.kind.localeCompare(second.kind) || first.id.localeCompare(second.id));
}
