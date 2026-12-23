import { Injectable, Optional } from '@angular/core';

import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';
import { SessionService } from '../../core/services';
import { StoryCompilerSourceRepository } from '../../data/repositories/story-compiler-source.repository';
import {
  CreateStoryExceptionInput,
  StoryCompilerPersistenceResult,
  StoryCompilerRepository,
} from '../../data/repositories/story-compiler.repository';
import { ContinuityContext } from '../continuity/continuity.models';
import { OfflineStoreService } from '../offline/offline-store.service';
import { compareStoryBuilds } from './story-change-intelligence';
import { StoryBuildComparison } from './story-change-intelligence.models';
import {
  StoryCompilerBuild,
  StoryCompilerRunRecord,
  StoryDirtyNode,
  StoryException,
} from './story-compiler.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import {
  StoryCompilerExecutor,
  StoryCompilerExecutorResult,
  StoryCompilerAbortError,
  isStoryCompilerAbort,
} from './story-compiler.executor';
import {
  markOfflineStoryCompilerSnapshot,
  mergeOfflineStoryCompilerSnapshot,
} from './story-compiler.offline';

export interface StoryCompilerExecutionTimings {
  readonly snapshotMs: number;
  readonly supportMs: number;
  readonly engineMs: number;
  readonly persistenceMs: number;
  readonly totalMs: number;
  readonly workerPostMessageMs: number | null;
  readonly workerRoundTripMs: number | null;
  readonly workerCompileMs: number | null;
  readonly workerTransportAndStartupMs: number | null;
}

export interface StoryCompilerExecution {
  readonly context: ContinuityContext;
  readonly snapshot: StoryCompilerSnapshot;
  readonly build: StoryCompilerBuild;
  readonly runId: string | null;
  readonly runKind: 'STANDARD' | 'DEEP';
  readonly history: readonly StoryCompilerRunRecord[];
  readonly comparison: StoryBuildComparison | null;
  readonly persistence: 'PERSISTED' | 'EPHEMERAL';
  readonly persistenceWarning: string | null;
  readonly snapshotSource: 'LIVE' | 'OFFLINE_CACHE';
  readonly executionTarget: StoryCompilerExecutorResult['executionTarget'];
  readonly workerFallback: boolean;
  readonly workUnits: number;
  readonly timings: StoryCompilerExecutionTimings;
}

export interface StoryCompilerRunOptions {
  readonly force?: boolean;
  readonly dirtyNodes?: readonly StoryDirtyNode[];
  readonly dirtyNodesComplete?: boolean;
  readonly runKind?: 'STANDARD' | 'DEEP';
}

/**
 * Orchestrates I/O around the pure compiler. Persistence failure never blocks
 * the report: the deterministic result remains usable and is marked ephemeral.
 */
@Injectable()
export class StoryCompilerService {
  private readonly requestedRevision = new Map<string, number>();
  private readonly persistenceQueue = new Map<string, Promise<void>>();
  private readonly activeRuns = new Map<string, {
    readonly revision: number;
    readonly controller: AbortController;
    requestRevision: number | null;
  }>();
  private observedUserId: string | null | undefined;

  constructor(
    private readonly source: StoryCompilerSourceRepository,
    private readonly persistence: StoryCompilerRepository,
    private readonly cache: ClientReadCacheService,
    private readonly offline: OfflineStoreService | null = null,
    private readonly executor: StoryCompilerExecutor = new StoryCompilerExecutor(),
    private readonly telemetry: PerformanceTelemetryService = new PerformanceTelemetryService(),
    @Optional() sessions: SessionService | null = null,
  ) {
    sessions?.onUserChange(user => {
      const userId = user?.id ?? null;
      if (this.observedUserId !== undefined && this.observedUserId !== userId)
        this.cancelAll();
      this.observedUserId = userId;
    });
  }

  compile(projectId: string, options: StoryCompilerRunOptions = {}): Promise<StoryCompilerExecution> {
    const revision = (this.requestedRevision.get(projectId) ?? 0) + 1;
    this.requestedRevision.set(projectId, revision);
    this.activeRuns.get(projectId)?.controller.abort();
    const controller = new AbortController();
    this.activeRuns.set(projectId, { revision, controller, requestRevision: null });
    return this.compileRequest(projectId, options, revision, controller).finally(() => {
      if (this.activeRuns.get(projectId)?.revision === revision)
        this.activeRuns.delete(projectId);
    });
  }

  cancel(projectId: string): void {
    const active = this.activeRuns.get(projectId);
    active?.controller.abort();
    if (active?.requestRevision !== null && active?.requestRevision !== undefined)
      void this.persistence.cancelBuild(projectId, active.requestRevision).catch(() => undefined);
    this.activeRuns.delete(projectId);
    this.requestedRevision.set(projectId, (this.requestedRevision.get(projectId) ?? 0) + 1);
  }

  cancelAll(): void {
    for (const projectId of [...this.activeRuns.keys()]) this.cancel(projectId);
  }

  private async compileRequest(
    projectId: string,
    options: StoryCompilerRunOptions,
    revision: number,
    controller: AbortController,
  ): Promise<StoryCompilerExecution> {
    const totalStartedAt = monotonicNow();
    let requestRevision: number | null = null;
    let ticketWarning: string | null = null;
    try {
      requestRevision = await this.persistence.beginBuild(projectId);
      const active = this.activeRuns.get(projectId);
      if (active?.revision === revision) active.requestRevision = requestRevision;
    } catch {
      ticketWarning = 'El informe puede ejecutarse, pero no puede ser autoritativo sin un ticket del servidor.';
    }
    throwIfAborted(controller.signal);
    const snapshotStartedAt = monotonicNow();
    const loaded = await this.loadSnapshot(projectId, options.force);
    const snapshot = loaded.snapshot;
    const snapshotMs = elapsed(snapshotStartedAt);

    const supportStartedAt = monotonicNow();
    const support = await this.loadSupport(projectId);
    const supportMs = elapsed(supportStartedAt);

    const engineStartedAt = monotonicNow();
    const executed = await this.executor.execute(
      {
        projectId,
        context: snapshot.continuity,
        snapshot,
        previousFindings: support.previous,
        previousManifest: support.manifest,
        exceptions: support.exceptions,
        dirtyNodes: options.dirtyNodes,
        dirtyNodesComplete: options.dirtyNodesComplete,
      },
      { signal: controller.signal },
    );
    throwIfAborted(controller.signal);
    const engineMs = elapsed(engineStartedAt);
    const build = executed.build;

    let persistenceWarning = [snapshot.sourceWarning, support.warning, ticketWarning]
      .filter(Boolean).join(' ') || null;
    let persisted = false;
    let runId: string | null = null;
    const persistenceStartedAt = monotonicNow();
    if (support.safeToPersist && requestRevision !== null) {
      try {
        throwIfAborted(controller.signal);
        const persistence = await this.persistIfCurrent(
          projectId,
          revision,
          requestRevision,
          build,
        );
        runId = persistence.runId;
        persisted = !persistence.stale;
        if (persistence.stale) {
          persistenceWarning = 'La compilación terminó obsoleta y no reemplazó un resultado más reciente.';
        }
      } catch (error) {
        if (isStoryCompilerAbort(error)) throw error;
        persistenceWarning = persistenceWarning
          ?? 'El informe es válido, pero esta compilación no pudo guardarse todavía.';
      }
    }
    const persistenceMs = elapsed(persistenceStartedAt);
    const totalMs = elapsed(totalStartedAt);
    this.recordTimings({
      snapshotMs,
      engineMs,
      persistenceMs,
      totalMs,
      workUnits: executed.workUnits,
      snapshotBytes: build.metrics.snapshotBytes,
    });

    return {
      context: snapshot.continuity,
      snapshot,
      build,
      runId,
      runKind: options.runKind ?? 'STANDARD',
      history: support.history,
      comparison: compareStoryBuilds(build, support.history[0] ?? null),
      persistence: persisted ? 'PERSISTED' : 'EPHEMERAL',
      persistenceWarning,
      snapshotSource: loaded.source,
      executionTarget: executed.executionTarget,
      workerFallback: executed.workerFallback,
      workUnits: executed.workUnits,
      timings: {
        snapshotMs,
        supportMs,
        engineMs,
        persistenceMs,
        totalMs,
        workerPostMessageMs: executed.workerTiming?.postMessageMs ?? null,
        workerRoundTripMs: executed.workerTiming?.roundTripMs ?? null,
        workerCompileMs: executed.workerTiming?.workerCompileMs ?? null,
        workerTransportAndStartupMs: executed.workerTiming?.transportAndStartupMs ?? null,
      },
    };
  }

  /** Explicit full run used from the editor/project; never runs per keystroke. */
  compileDeep(projectId: string): Promise<StoryCompilerExecution> {
    return this.compile(projectId, {
      force: true,
      runKind: 'DEEP',
      dirtyNodes: [{ kind: 'ENGINE', id: 'manual-deep-compile', projectId }],
    });
  }

  async createException(input: CreateStoryExceptionInput): Promise<StoryException> {
    const exception = await this.persistence.createException(input);
    this.cache.invalidate(`project:${exception.projectId}:story-compiler:snapshot`);
    return exception;
  }

  async disableException(projectId: string, exceptionId: string): Promise<void> {
    await this.persistence.disableException(projectId, exceptionId);
    this.cache.invalidate(`project:${projectId}:story-compiler:snapshot`);
  }

  private async loadSnapshot(
    projectId: string,
    force = false,
  ): Promise<{ snapshot: StoryCompilerSnapshot; source: 'LIVE' | 'OFFLINE_CACHE' }> {
    try {
      const snapshot = await this.cache.getOrLoad(
        `project:${projectId}:story-compiler:snapshot`,
        async () => {
          const fresh = await this.source.getSnapshot(projectId);
          try {
            await this.offline?.putStoryCompilerSnapshot(projectId, fresh);
          } catch {
            // The live report remains valid when device storage is unavailable.
          }
          return fresh;
        },
        { scope: 'story-compiler', ttlMs: 30_000, force },
      );
      return {
        snapshot: await this.overlayPending(projectId, snapshot),
        source: 'LIVE',
      };
    } catch (sourceError) {
      let cached = null;
      try {
        cached = await this.offline?.getStoryCompilerSnapshot(projectId) ?? null;
      } catch {
        // Preserve the original source error; it explains why compilation failed.
      }
      if (!cached) throw sourceError;
      return {
        snapshot: await this.overlayPending(
          projectId,
          markOfflineStoryCompilerSnapshot(cached.snapshot, cached.cachedAt),
        ),
        source: 'OFFLINE_CACHE',
      };
    }
  }

  private async overlayPending(
    projectId: string,
    snapshot: StoryCompilerSnapshot,
  ): Promise<StoryCompilerSnapshot> {
    try {
      const pending = await this.offline?.pendingInProject(projectId) ?? [];
      return mergeOfflineStoryCompilerSnapshot(snapshot, pending);
    } catch {
      return snapshot;
    }
  }

  private recordTimings(input: {
    snapshotMs: number;
    engineMs: number;
    persistenceMs: number;
    totalMs: number;
    workUnits: number;
    snapshotBytes: number | null;
  }): void {
    this.telemetry.record({
      metric: 'STORY_COMPILER_SNAPSHOT_LOAD',
      context: 'CONTINUITY',
      durationMs: input.snapshotMs,
      numericValue: input.snapshotBytes ?? undefined,
    });
    this.telemetry.record({
      metric: 'STORY_COMPILER_ENGINE',
      context: 'CONTINUITY',
      durationMs: input.engineMs,
      numericValue: input.workUnits,
    });
    this.telemetry.record({
      metric: 'STORY_COMPILER_PERSISTENCE',
      context: 'CONTINUITY',
      durationMs: input.persistenceMs,
    });
    this.telemetry.record({
      metric: 'STORY_COMPILER_TOTAL',
      context: 'CONTINUITY',
      durationMs: input.totalMs,
    });
  }

  private persistIfCurrent(
    projectId: string,
    revision: number,
    requestRevision: number,
    build: StoryCompilerBuild,
  ): Promise<StoryCompilerPersistenceResult> {
    const previous = this.persistenceQueue.get(projectId) ?? Promise.resolve();
    const queued = previous.catch(() => undefined).then(async () => {
      if (this.requestedRevision.get(projectId) !== revision)
        return {
          runId: null,
          stale: true,
          duplicate: false,
          authoritativeRevision: requestRevision,
        } as const;
      return this.persistence.persistBuild(build, requestRevision);
    });
    const tail = queued.then(() => undefined, () => undefined);
    this.persistenceQueue.set(projectId, tail);
    void tail.finally(() => {
      if (this.persistenceQueue.get(projectId) === tail)
        this.persistenceQueue.delete(projectId);
    });
    return queued;
  }

  private async loadSupport(projectId: string): Promise<{
    previous: Awaited<ReturnType<StoryCompilerRepository['listCurrentFindings']>>;
    exceptions: StoryException[];
    manifest: Awaited<ReturnType<StoryCompilerRepository['getLatestManifest']>>;
    history: StoryCompilerRunRecord[];
    safeToPersist: boolean;
    warning: string | null;
  }> {
    const [previous, exceptions, manifest, history] = await Promise.allSettled([
      this.persistence.listCurrentFindings(projectId),
      this.persistence.listExceptions(projectId),
      this.persistence.getLatestManifest(projectId),
      this.persistence.listRecentBuilds(projectId, 5),
    ]);
    return {
      previous: previous.status === 'fulfilled' ? previous.value : [],
      exceptions: exceptions.status === 'fulfilled' ? exceptions.value : [],
      manifest: manifest.status === 'fulfilled' ? manifest.value : null,
      history: history.status === 'fulfilled' ? history.value : [],
      safeToPersist: previous.status === 'fulfilled'
        && exceptions.status === 'fulfilled'
        && manifest.status === 'fulfilled',
      warning: previous.status === 'rejected' || exceptions.status === 'rejected' || manifest.status === 'rejected'
        ? 'El motor compiló con el snapshot actual, sin historial ni excepciones remotas.'
        : history.status === 'rejected'
          ? 'La compilación es válida, pero el comparador histórico no está disponible.'
          : null,
    };
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new StoryCompilerAbortError();
}

function monotonicNow(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

function elapsed(startedAt: number): number {
  return Math.round((monotonicNow() - startedAt) * 100) / 100;
}
