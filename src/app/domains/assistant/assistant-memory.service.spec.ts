import { describe, expect, it, vi } from 'vitest';

import { AssistantMemoryRepository } from '../../data/repositories/assistant-memory.repository';
import { ClientReadCacheService } from '../../core/client-read-cache.service';
import { ProjectReadInvalidationService } from '../../data/project-read-invalidation.service';
import type { SessionService } from '../../core/services';
import { normalizeAssistantMemory, type AssistantMemory, type UpsertAssistantMemory } from './assistant-memory.models';
import { AssistantMemoryService, type AssistantMemoryFreshness } from './assistant-memory.service';

class FakeMemoryRepository extends AssistantMemoryRepository {
  readonly listSpy = vi.fn(async (): Promise<AssistantMemory[]> => []);
  readonly upsertSpy = vi.fn(async (input: UpsertAssistantMemory): Promise<AssistantMemory> => ({
    id: 'saved', projectId: input.projectId, kind: input.kind, memoryKey: input.memoryKey,
    summary: input.summary, structuredData: input.structuredData ?? {}, sourceDocumentId: input.sourceDocumentId ?? null,
    sourceEntityId: input.sourceEntityId ?? null, confidence: input.confidence ?? 1, fingerprint: 'fingerprint',
    status: 'ACTIVE', createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-09-10T00:00:00Z',
  }));
  override list(projectId: string): Promise<AssistantMemory[]> { return this.listSpy(projectId); }
  override upsert(input: UpsertAssistantMemory): Promise<AssistantMemory> { return this.upsertSpy(input); }
  override archive(): Promise<void> { return Promise.resolve(); }
}

const freshness: AssistantMemoryFreshness = {
  currentDocumentId: 'chapter-4', currentDocumentFingerprint: 'source-now',
  currentDocumentVersion: 4, currentDocumentUpdatedAt: '2026-09-24T10:00:00.000Z', currentDocumentOrder: 4,
  currentDocuments: [
      { id: 'chapter-4', order: 4, sourceVersion: 4, sourceUpdatedAt: '2026-09-24T10:00:00.000Z' },
      { id: 'chapter-2', order: 2, sourceVersion: 2, sourceUpdatedAt: '2026-09-20T10:00:00.000Z' },
      { id: 'chapter-30', order: 30, sourceVersion: 1, sourceUpdatedAt: '2026-09-24T10:00:00.000Z' },
  ],
  currentEntityIds: ['luma'], compilerSnapshotFingerprint: 'snapshot-now',
};

function memory(overrides: Partial<AssistantMemory>): AssistantMemory {
  const row = {
    id: 'memory', projectId: 'project-1', kind: 'SESSION_SUMMARY', memoryKey: 'session', summary: 'Resumen',
    structuredData: {}, sourceDocumentId: null, sourceEntityId: null, confidence: 1,
    status: 'ACTIVE', createdAt: '', updatedAt: '', ...overrides,
  } as const;
  const fingerprint = normalizeAssistantMemory({
    projectId: row.projectId, kind: row.kind, memoryKey: row.memoryKey, summary: row.summary,
    structuredData: row.structuredData, sourceDocumentId: row.sourceDocumentId,
    sourceEntityId: row.sourceEntityId, confidence: row.confidence,
  }).fingerprint;
  return { ...row, fingerprint };
}

describe('AssistantMemoryService', () => {
  it('batches retrieval through one cached project read', async () => {
    const repository = new FakeMemoryRepository();
    const service = new AssistantMemoryService(repository);
    await service.relevant('project-1', 'primera consulta', freshness);
    await service.relevant('project-1', 'segunda consulta', freshness);
    expect(repository.listSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps two projects in separate memory cache entries', async () => {
    const repository = new FakeMemoryRepository();
    repository.listSpy.mockImplementation(async projectId => [memory({ id: `memory-${projectId}`, projectId })]);
    const service = new AssistantMemoryService(repository);
    expect((await service.relevant('project-a', '', freshness)).map(item => item.projectId)).toEqual(['project-a']);
    expect((await service.relevant('project-b', '', freshness)).map(item => item.projectId)).toEqual(['project-b']);
    expect(repository.listSpy).toHaveBeenCalledTimes(2);
  });

  it('persists accepted chapter summaries with their source document revision', async () => {
    const repository = new FakeMemoryRepository();
    const service = new AssistantMemoryService(repository);
    await service.rememberChapterSummary('project-1', 'chapter-4', 'Capítulo 4', 'Resumen aceptado', 'context-fingerprint', 4, '2026-09-24T10:00:00.000Z');
    expect(repository.upsertSpy).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'project-1', kind: 'CHAPTER_SUMMARY', memoryKey: 'chapter:chapter-4',
      summary: 'Resumen aceptado', sourceDocumentId: 'chapter-4',
      structuredData: expect.objectContaining({ acceptedByWriter: true, sourceFingerprint: 'context-fingerprint', sourceVersion: 4, sourceUpdatedAt: '2026-09-24T10:00:00.000Z' }),
    }));
  });

  it('drops stale summaries, deleted sources and compiler memory from an older snapshot', async () => {
    const repository = new FakeMemoryRepository();
    repository.listSpy.mockResolvedValue([
      memory({ id: 'fresh-current', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'chapter-4',
        structuredData: { sourceFingerprint: 'source-now', sourceVersion: 4, sourceUpdatedAt: '2026-09-24T10:00:00.000Z' } }),
      memory({ id: 'stale-current', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'chapter-4',
        structuredData: { sourceFingerprint: 'source-old', sourceVersion: 3, sourceUpdatedAt: '2026-09-20T10:00:00.000Z' } }),
      memory({ id: 'deleted-source', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'deleted',
        structuredData: { sourceFingerprint: 'hash', sourceVersion: 1, sourceUpdatedAt: '2026-09-01T00:00:00.000Z' } }),
      memory({ id: 'future-source', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'chapter-30',
        structuredData: { sourceFingerprint: 'hash', sourceVersion: 1, sourceUpdatedAt: '2026-09-24T10:00:00.000Z' } }),
      memory({ id: 'stale-compiler', kind: 'COMPILER_STATE', structuredData: { snapshotFingerprint: 'snapshot-old' } }),
    ]);
    const service = new AssistantMemoryService(repository);
    expect((await service.relevant('project-1', 'resumen', freshness)).map(item => item.id)).toEqual(['fresh-current']);
  });

  it('verifies the stored memory fingerprint instead of trusting a stale/tampered row', async () => {
    const repository = new FakeMemoryRepository();
    const valid = memory({ id: 'verified' });
    repository.listSpy.mockResolvedValue([
      valid,
      { ...valid, id: 'tampered', summary: 'Texto alterado sin actualizar su fingerprint' },
    ]);
    const service = new AssistantMemoryService(repository);
    expect((await service.relevant('project-1', '', freshness)).map(item => item.id)).toEqual(['verified']);
  });

  it('reports modified, deleted, later and unverified sources without returning their text', async () => {
    const repository = new FakeMemoryRepository();
    const current = memory({ id: 'current', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'chapter-4', structuredData: {
      sourceFingerprint: 'source-now', sourceVersion: 4, sourceUpdatedAt: '2026-09-24T10:00:00.000Z',
    } });
    const modified = memory({ id: 'modified', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'chapter-4', structuredData: {
      sourceFingerprint: 'old-hash', sourceVersion: 3, sourceUpdatedAt: '2026-09-20T10:00:00.000Z',
    } });
    const deleted = memory({ id: 'deleted', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'gone', structuredData: {
      sourceFingerprint: 'hash', sourceVersion: 1, sourceUpdatedAt: '2026-09-01T00:00:00.000Z',
    } });
    const later = memory({ id: 'later', kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'chapter-30', structuredData: {
      sourceFingerprint: 'hash', sourceVersion: 1, sourceUpdatedAt: '2026-09-24T10:00:00.000Z',
    } });
    const unverified = memory({ id: 'unverified' });
    repository.listSpy.mockResolvedValue([current, modified, deleted, later, unverified]);
    const service = new AssistantMemoryService(repository);
    const result = await service.selectRelevant('project-1', '', { ...freshness, sourceInventoryComplete: true });
    expect(result.memories.map(item => item.id)).toEqual(['current', 'unverified']);
    expect(result.sources).toEqual({ MODIFIED: 1, DELETED: 1, UNAVAILABLE: 0, LATER: 1, UNVERIFIED: 1 });
    expect(JSON.stringify(result.sources)).not.toContain('old-hash');
  });

  it('does not relabel an expired memory cache as current when offline', async () => {
    vi.useFakeTimers();
    try {
      const repository = new FakeMemoryRepository();
      repository.listSpy.mockResolvedValueOnce([memory({ id: 'cached' })]).mockRejectedValueOnce(new Error('offline'));
      const service = new AssistantMemoryService(repository);
      expect((await service.selectRelevant('project-1', '', freshness)).memories.map(item => item.id)).toEqual(['cached']);
      vi.advanceTimersByTime(15_001);
      const offline = await service.selectRelevant('project-1', '', freshness);
      expect(offline.memories).toEqual([]);
      expect(offline.sources.UNAVAILABLE).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops a summary from another chapter when that source version changes', async () => {
    const repository = new FakeMemoryRepository();
    repository.listSpy.mockResolvedValue([memory({ kind: 'CHAPTER_SUMMARY', sourceDocumentId: 'chapter-2',
      structuredData: { sourceFingerprint: 'hash', sourceVersion: 1, sourceUpdatedAt: '2026-09-01T00:00:00.000Z' } })]);
    const service = new AssistantMemoryService(repository);
    expect(await service.relevant('project-1', 'resumen', freshness)).toEqual([]);
  });

  it('invalidates an entity note when the structured entity is deleted from complete coverage', async () => {
    const repository = new FakeMemoryRepository();
    repository.listSpy.mockResolvedValue([memory({ id: 'entity-note', kind: 'ENTITY_NOTE', sourceEntityId: 'luma' })]);
    const service = new AssistantMemoryService(repository);
    const result = await service.selectRelevant('project-1', '', {
      ...freshness, currentEntityIds: [], entityInventoryComplete: true,
    });
    expect(result.memories).toEqual([]);
    expect(result.sources.DELETED).toBe(1);
  });

  it('clears project memory reads when the shared project mutation boundary fires', async () => {
    const repository = new FakeMemoryRepository();
    repository.listSpy.mockResolvedValueOnce([memory({ id: 'before' })]).mockResolvedValueOnce([memory({ id: 'after' })]);
    const invalidation = new ProjectReadInvalidationService(new ClientReadCacheService());
    const service = new AssistantMemoryService(repository, null, invalidation);
    expect((await service.relevant('project-1', '', freshness)).map(item => item.id)).toEqual(['before']);
    invalidation.projectChanged('project-1');
    expect((await service.relevant('project-1', '', freshness)).map(item => item.id)).toEqual(['after']);
    expect(repository.listSpy).toHaveBeenCalledTimes(2);
  });

  it('does not reuse memory after an account switch, including when switching back', async () => {
    const repository = new FakeMemoryRepository();
    repository.listSpy.mockResolvedValueOnce([memory({ id: 'account-a' })])
      .mockResolvedValueOnce([memory({ id: 'account-b' })])
      .mockResolvedValueOnce([memory({ id: 'account-a-refetched' })]);
    let userId: string | null = 'user-a';
    let onUserChange: ((user: { id: string } | null) => void) | null = null;
    const sessions = {
      user: () => userId ? ({ id: userId }) : null,
      onUserChange: (listener: (user: { id: string } | null) => void) => { onUserChange = listener; return () => undefined; },
    } as unknown as SessionService;
    const service = new AssistantMemoryService(repository, sessions);

    expect((await service.relevant('project-1', '', freshness)).map(item => item.id)).toEqual(['account-a']);
    userId = 'user-b';
    onUserChange?.({ id: 'user-b' });
    expect((await service.relevant('project-1', '', freshness)).map(item => item.id)).toEqual(['account-b']);
    userId = 'user-a';
    onUserChange?.({ id: 'user-a' });
    expect((await service.relevant('project-1', '', freshness)).map(item => item.id)).toEqual(['account-a-refetched']);
    expect(repository.listSpy).toHaveBeenCalledTimes(3);
  });
});
