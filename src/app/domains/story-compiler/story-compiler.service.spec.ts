import { describe, expect, it } from 'vitest';

import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { StoryCompilerSourceRepository } from '../../data/repositories/story-compiler-source.repository';
import {
  CreateStoryExceptionInput,
  StoryCompilerRepository,
} from '../../data/repositories/story-compiler.repository';
import { ContinuityContext } from '../continuity/continuity.models';
import {
  StoryCompilerBuild,
  StoryException,
  StoryFinding,
  StoryCompilerManifest,
} from './story-compiler.models';
import { StoryCompilerSnapshot } from './story-compiler.snapshot';
import { StoryCompilerService } from './story-compiler.service';
import { StoryCompilerAbortError } from './story-compiler.executor';
import { OfflineStoreService } from '../offline/offline-store.service';
import { SessionService } from '../../core/services';

const EMPTY: ContinuityContext = {
  documents: [{ id: 'c1', title: 'Uno', order: 1, wordCount: 10 }],
  entities: [], mentions: [], events: [], threads: [],
};

describe('StoryCompilerService', () => {
  it('shares a fresh snapshot and persists each explicit build', async () => {
    const source = new FakeSource();
    const persistence = new FakePersistence();
    const service = new StoryCompilerService(source, persistence, new ClientReadCacheService());
    const first = await service.compile('p1');
    const second = await service.compile('p1');
    const deep = await service.compileDeep('p1');
    expect(first.persistence).toBe('PERSISTED');
    expect(second.persistence).toBe('PERSISTED');
    expect(deep.runKind).toBe('DEEP');
    expect(deep.build.manifest.executionMode).toBe('FULL');
    expect(deep.runId).toBe('run-3');
    expect(source.loads).toBe(2);
    expect(persistence.builds).toBe(3);
  });

  it('keeps a valid ephemeral report when the new persistence migration is unavailable', async () => {
    const persistence = new FakePersistence();
    persistence.fail = true;
    const service = new StoryCompilerService(new FakeSource(), persistence, new ClientReadCacheService());
    const result = await service.compile('p1');
    expect(result.build.summary.state).toBe('WARNING');
    expect(result.build.summary.coverage).toBe('PARTIAL');
    expect(result.persistence).toBe('EPHEMERAL');
    expect(result.persistenceWarning).toMatch(/sin historial|no pudo guardarse/u);
  });

  it('falls back to the account-scoped device snapshot and overlays pending changes', async () => {
    const source = new FakeSource();
    source.fail = true;
    const cached = await new FakeSource().getSnapshot();
    const offline = {
      getStoryCompilerSnapshot: async () => ({
        id: 'user:p1', userId: 'user', projectId: 'p1', snapshot: cached,
        cachedAt: '2026-09-09T10:00:00Z', compilerVersion: '6.0.0',
      }),
      pendingInProject: async () => [{
        localId: 'local-c2', userId: 'user', projectId: 'p1', remoteId: 'c2',
        kind: 'CHAPTER', title: 'Dos', payload: { content: 'capítulo local' },
        baseVersion: null, serverUpdatedAt: null, syncState: 'PENDING',
        lastError: null, updatedAt: '2026-09-09T10:01:00Z',
      }],
    } as unknown as OfflineStoreService;
    const service = new StoryCompilerService(
      source,
      new FakePersistence(),
      new ClientReadCacheService(),
      offline,
    );

    const result = await service.compile('p1');
    expect(result.snapshotSource).toBe('OFFLINE_CACHE');
    expect(result.context.documents.map(item => item.id)).toEqual(['c1', 'c2']);
    expect(result.persistenceWarning).toContain('Sin conexión');
    expect(result.persistenceWarning).toContain('cambios locales');
  });

  it('does not persist an older concurrent build after a newer request exists', async () => {
    const source = new DeferredSource();
    const persistence = new FakePersistence();
    const service = new StoryCompilerService(
      source,
      persistence,
      new ClientReadCacheService(),
    );

    const older = service.compile('p1');
    const newer = service.compile('p1');
    const olderRejected = expect(older).rejects.toBeInstanceOf(StoryCompilerAbortError);
    source.release(await new FakeSource().getSnapshot());
    const newerResult = await newer;
    await olderRejected;

    expect(persistence.builds).toBe(1);
    expect(newerResult.persistence).toBe('PERSISTED');
  });

  it('rejects a stale build across independent clients at the persistence boundary', async () => {
    const persistence = new FakePersistence();
    const olderSource = new DeferredSource();
    const olderService = new StoryCompilerService(
      olderSource,
      persistence,
      new ClientReadCacheService(),
    );
    const newerService = new StoryCompilerService(
      new FakeSource(),
      persistence,
      new ClientReadCacheService(),
    );

    const older = olderService.compile('p1');
    await olderSource.waitUntilRequested();
    const newer = await newerService.compile('p1');
    olderSource.release(await new FakeSource().getSnapshot());
    const stale = await older;

    expect(newer.persistence).toBe('PERSISTED');
    expect(stale.persistence).toBe('EPHEMERAL');
    expect(stale.persistenceWarning).toContain('obsoleta');
    expect(persistence.builds).toBe(1);
  });

  it('recovers after a persistence failure without reusing the failed ticket', async () => {
    const persistence = new FakePersistence();
    persistence.failPersist = true;
    const service = new StoryCompilerService(
      new FakeSource(), persistence, new ClientReadCacheService(),
    );
    const failed = await service.compile('p1');
    persistence.failPersist = false;
    const recovered = await service.compile('p1');
    expect(failed.persistence).toBe('EPHEMERAL');
    expect(recovered.persistence).toBe('PERSISTED');
    expect(persistence.latestRequestedRevision).toBe(2);
    expect(persistence.builds).toBe(1);
  });

  it('cancels in-flight work when the authenticated account changes', async () => {
    const source = new DeferredSource();
    const sessions = new FakeSessions();
    const service = new StoryCompilerService(
      source,
      new FakePersistence(),
      new ClientReadCacheService(),
      null,
      undefined,
      undefined,
      sessions as unknown as SessionService,
    );
    const pending = service.compile('p1');
    const rejected = expect(pending).rejects.toBeInstanceOf(StoryCompilerAbortError);
    await source.waitUntilRequested();
    sessions.emit(null);
    source.release(await new FakeSource().getSnapshot());
    await rejected;
  });
});

class FakeSource extends StoryCompilerSourceRepository {
  loads = 0;
  fail = false;
  override async getSnapshot(): Promise<StoryCompilerSnapshot> {
    this.loads += 1;
    if (this.fail) throw new Error('offline');
    return {
      continuity: EMPTY, timelineEvents: [], timelineStates: [], timelineParticipations: [],
      narrativeFindings: [], reviewedDocumentIds: [],
      coverage: { continuity: true, timeline: true, revision: false }, sourceWarning: null,
    };
  }
}

class FakePersistence extends StoryCompilerRepository {
  builds = 0;
  fail = false;
  failPersist = false;
  latest: StoryCompilerManifest | null = null;
  latestRequestedRevision = 0;
  override async beginBuild(): Promise<number> {
    if (this.fail) throw new Error('missing migration');
    this.latestRequestedRevision += 1;
    return this.latestRequestedRevision;
  }
  override async cancelBuild(_projectId: string, requestRevision: number): Promise<void> {
    if (requestRevision === this.latestRequestedRevision)
      this.latestRequestedRevision += 1;
  }
  override async getLatestManifest(): Promise<StoryCompilerManifest | null> {
    if (this.fail) throw new Error('missing migration');
    return this.latest;
  }
  override async listCurrentFindings(): Promise<StoryFinding[]> {
    if (this.fail) throw new Error('missing migration');
    return [];
  }
  override async listExceptions(): Promise<StoryException[]> {
    if (this.fail) throw new Error('missing migration');
    return [];
  }
  override async persistBuild(_build: StoryCompilerBuild, requestRevision: number) {
    if (this.fail || this.failPersist) throw new Error('missing migration');
    if (requestRevision < this.latestRequestedRevision) return {
      runId: null,
      stale: true,
      duplicate: false,
      authoritativeRevision: this.latestRequestedRevision,
    };
    this.builds += 1;
    this.latest = _build.manifest;
    return {
      runId: `run-${this.builds}`,
      stale: false,
      duplicate: false,
      authoritativeRevision: this.latestRequestedRevision,
    };
  }
  override async createException(_input: CreateStoryExceptionInput): Promise<StoryException> {
    throw new Error('not used');
  }
  override async disableException(): Promise<void> {}
}

class FakeSessions {
  private listener: ((user: { id: string } | null) => void) | null = null;
  onUserChange(listener: (user: { id: string } | null) => void): () => void {
    this.listener = listener;
    listener({ id: 'user-a' });
    return () => { this.listener = null; };
  }
  emit(user: { id: string } | null): void {
    this.listener?.(user);
  }
}

class DeferredSource extends StoryCompilerSourceRepository {
  private resolveSnapshot: ((snapshot: StoryCompilerSnapshot) => void) | null = null;
  private resolveRequested: (() => void) | null = null;
  private readonly requested = new Promise<void>(resolve => {
    this.resolveRequested = resolve;
  });

  override getSnapshot(): Promise<StoryCompilerSnapshot> {
    this.resolveRequested?.();
    return new Promise(resolve => {
      this.resolveSnapshot = resolve;
    });
  }

  waitUntilRequested(): Promise<void> {
    return this.requested;
  }

  release(snapshot: StoryCompilerSnapshot): void {
    this.resolveSnapshot?.(snapshot);
  }
}
