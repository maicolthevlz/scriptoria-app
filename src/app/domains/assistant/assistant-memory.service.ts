import { Injectable, Optional } from '@angular/core';

import { AssistantMemoryRepository } from '../../data/repositories/assistant-memory.repository';
import { ProjectReadInvalidationService } from '../../data/project-read-invalidation.service';
import { SessionService } from '../../core/services';
import type { StoryCompilerExecution } from '../story-compiler/story-compiler.service';
import { assistantMemoryFingerprintMatches, rankAssistantMemories, type AssistantMemory, type UpsertAssistantMemory } from './assistant-memory.models';

export interface AssistantMemoryFreshness {
  readonly currentDocumentId: string;
  readonly currentDocumentFingerprint: string;
  readonly currentDocumentVersion: number | null;
  readonly currentDocumentUpdatedAt: string | null;
  readonly currentDocumentOrder: number | null;
  readonly currentDocuments: readonly {
    readonly id: string;
    readonly order: number | null;
    readonly sourceVersion: number | null;
    readonly sourceUpdatedAt: string | null;
  }[];
  readonly currentEntityIds?: readonly string[];
  readonly sourceInventoryComplete?: boolean;
  readonly entityInventoryComplete?: boolean;
  readonly compilerSnapshotFingerprint: string | null;
}

export type AssistantMemorySourceStatus = 'MODIFIED' | 'DELETED' | 'UNAVAILABLE' | 'LATER' | 'UNVERIFIED';
export interface AssistantMemorySelection {
  readonly memories: readonly AssistantMemory[];
  readonly sources: Readonly<Record<AssistantMemorySourceStatus, number>>;
}

interface CachedMemories {
  readonly values: AssistantMemory[];
  readonly expiresAt: number;
}

const MEMORY_CACHE_TTL_MS = 15_000;

@Injectable({ providedIn: 'root' })
export class AssistantMemoryService {
  private readonly cache = new Map<string, CachedMemories>();
  private observedUserId: string | null | undefined;
  private cacheGeneration = 0;

  constructor(
    private readonly repository: AssistantMemoryRepository,
    @Optional() private readonly sessions: SessionService | null = null,
    @Optional() invalidation: ProjectReadInvalidationService | null = null,
  ) {
    invalidation?.onProjectChanged(projectId => this.clearCache(projectId));
    sessions?.onUserChange(user => {
      const userId = user?.id ?? null;
      if (this.observedUserId !== undefined && this.observedUserId !== userId) {
        this.cache.clear();
        this.cacheGeneration += 1;
      }
      this.observedUserId = userId;
    });
  }

  async relevant(projectId: string, query: string, freshness: AssistantMemoryFreshness, limit = 12): Promise<AssistantMemory[]> {
    return [...(await this.selectRelevant(projectId, query, freshness, limit)).memories];
  }

  async selectRelevant(projectId: string, query: string, freshness: AssistantMemoryFreshness, limit = 12): Promise<AssistantMemorySelection> {
    const userId = this.sessions?.user()?.id ?? null;
    if (this.observedUserId !== undefined && this.observedUserId !== userId) {
      this.cache.clear();
      this.cacheGeneration += 1;
    }
    this.observedUserId = userId;
    const generation = this.cacheGeneration;
    const cacheKey = `${userId ?? 'anonymous'}:${projectId}`;
    let entry = this.cache.get(cacheKey);
    if (!entry || entry.expiresAt <= Date.now()) {
      let memories: AssistantMemory[];
      let staleCacheUnavailable = 0;
      try {
        memories = await this.repository.list(projectId);
      } catch (error) {
        if (!entry) throw error;
        // An expired row cache cannot prove source freshness after a network
        // failure. Do not refresh its TTL or pass old summaries as current.
        staleCacheUnavailable = Math.max(1, entry.values.length);
        memories = [];
      }
      if (generation !== this.cacheGeneration || userId !== (this.sessions?.user()?.id ?? null)) return emptyMemorySelection();
      if (staleCacheUnavailable) return unavailableMemorySelection(staleCacheUnavailable);
      entry = { values: memories, expiresAt: Date.now() + MEMORY_CACHE_TTL_MS };
      this.cache.set(cacheKey, entry);
    }
    const sources: Record<AssistantMemorySourceStatus, number> = {
      MODIFIED: 0, DELETED: 0, UNAVAILABLE: 0, LATER: 0, UNVERIFIED: 0,
    };
    const usable: AssistantMemory[] = [];
    for (const memory of entry.values) {
      const status = memorySourceStatus(memory, freshness);
      if (status === 'CURRENT') usable.push(memory);
      else if (status === 'UNVERIFIED') {
        usable.push(memory);
        sources.UNVERIFIED += 1;
      } else if (status !== 'ARCHIVED') sources[status] += 1;
    }
    return { memories: rankAssistantMemories(usable, query, limit), sources };
  }

  async remember(input: UpsertAssistantMemory): Promise<AssistantMemory> {
    const userId = this.sessions?.user()?.id ?? null;
    const generation = this.cacheGeneration;
    const saved = await this.repository.upsert(input);
    if (generation !== this.cacheGeneration || userId !== (this.sessions?.user()?.id ?? null)) return saved;
    const key = `${userId ?? 'anonymous'}:${input.projectId}`;
    const current = this.cache.get(key)?.values ?? [];
    this.cache.set(key, {
      values: [saved, ...current.filter(item => item.id !== saved.id && !(item.kind === saved.kind && item.memoryKey === saved.memoryKey))],
      expiresAt: Date.now() + MEMORY_CACHE_TTL_MS,
    });
    return saved;
  }

  async archive(projectId: string, id: string): Promise<void> {
    await this.repository.archive(projectId, id);
    this.cacheGeneration += 1;
    for (const [key, entry] of this.cache) {
      if (key.endsWith(`:${projectId}`)) {
        this.cache.set(key, { values: entry.values.filter(memory => memory.id !== id), expiresAt: Date.now() + MEMORY_CACHE_TTL_MS });
      }
    }
  }

  async rememberCompilerState(projectId: string, execution: StoryCompilerExecution): Promise<void> {
    const summary = execution.build.summary;
    await this.remember({
      projectId,
      kind: 'COMPILER_STATE',
      memoryKey: 'latest-story-build',
      summary: `Integridad: ${summary.errors} errores, ${summary.warnings} advertencias, ${summary.risks} riesgos y ${summary.information} notas.`,
      confidence: 1,
      structuredData: {
        engineVersion: execution.build.manifest.storyCompilerVersion,
        builtAt: execution.build.manifest.builtAt,
        summary,
        sections: execution.build.sections,
        snapshotFingerprint: execution.build.manifest.snapshotFingerprint,
      },
    });
  }

  async rememberChapterSummary(
    projectId: string,
    documentId: string,
    documentTitle: string,
    summary: string,
    sourceFingerprint: string | null,
    sourceVersion: number | null = null,
    sourceUpdatedAt: string | null = null,
  ): Promise<AssistantMemory> {
    return this.remember({
      projectId,
      kind: 'CHAPTER_SUMMARY',
      memoryKey: `chapter:${documentId}`,
      summary,
      sourceDocumentId: documentId,
      confidence: 1,
      structuredData: {
        documentTitle: documentTitle.trim().slice(0, 160),
        sourceFingerprint,
        sourceVersion,
        sourceUpdatedAt,
        acceptedByWriter: true,
        updatedAt: new Date().toISOString(),
      },
    });
  }

  clearCache(projectId?: string): void {
    this.cacheGeneration += 1;
    if (projectId) {
      for (const key of this.cache.keys()) if (key.endsWith(`:${projectId}`)) this.cache.delete(key);
    } else this.cache.clear();
  }
}

function memorySourceStatus(memory: AssistantMemory, freshness: AssistantMemoryFreshness): AssistantMemorySourceStatus | 'CURRENT' | 'ARCHIVED' {
  if (memory.status !== 'ACTIVE') return 'ARCHIVED';
  if (!assistantMemoryFingerprintMatches(memory)) return 'MODIFIED';
  const document = memory.sourceDocumentId
    ? freshness.currentDocuments.find(item => item.id === memory.sourceDocumentId)
    : null;
  if (memory.sourceDocumentId && !document) return freshness.sourceInventoryComplete ? 'DELETED' : 'UNAVAILABLE';
  if (memory.sourceDocumentId && (typeof memory.structuredData['sourceVersion'] !== 'number'
    || typeof memory.structuredData['sourceUpdatedAt'] !== 'string')) return 'UNAVAILABLE';
  if (document && document.id !== freshness.currentDocumentId && document.order !== null
    && (freshness.currentDocumentOrder === null || document.order > freshness.currentDocumentOrder)) return 'LATER';
  if (document && document.id !== freshness.currentDocumentId && document.order === null) return 'UNAVAILABLE';
  if (memory.sourceEntityId && (!freshness.currentEntityIds || !freshness.currentEntityIds.includes(memory.sourceEntityId))) {
    return freshness.entityInventoryComplete ? 'DELETED' : 'UNAVAILABLE';
  }

  if (memory.sourceDocumentId) {
    const sourceFingerprint = memory.structuredData['sourceFingerprint'];
    if (!document) return 'UNAVAILABLE';
    if (memory.sourceDocumentId === freshness.currentDocumentId) {
      if (typeof sourceFingerprint !== 'string' || !sourceFingerprint
        || sourceFingerprint !== freshness.currentDocumentFingerprint) return 'MODIFIED';
      if (memory.structuredData['sourceVersion'] !== freshness.currentDocumentVersion
        || memory.structuredData['sourceUpdatedAt'] !== freshness.currentDocumentUpdatedAt) return 'MODIFIED';
    } else {
      if (typeof memory.structuredData['sourceVersion'] !== 'number'
        || typeof memory.structuredData['sourceUpdatedAt'] !== 'string') return 'UNAVAILABLE';
      if (memory.structuredData['sourceVersion'] !== document.sourceVersion
        || memory.structuredData['sourceUpdatedAt'] !== document.sourceUpdatedAt) return 'MODIFIED';
    }
  }
  if (memory.kind === 'COMPILER_STATE') {
    if (!freshness.compilerSnapshotFingerprint
      || memory.structuredData['snapshotFingerprint'] !== freshness.compilerSnapshotFingerprint) return 'MODIFIED';
  }
  if (!memory.sourceDocumentId && memory.kind !== 'COMPILER_STATE') return 'UNVERIFIED';
  return 'CURRENT';
}

function emptyMemorySelection(): AssistantMemorySelection {
  return { memories: [], sources: { MODIFIED: 0, DELETED: 0, UNAVAILABLE: 0, LATER: 0, UNVERIFIED: 0 } };
}

function unavailableMemorySelection(count: number): AssistantMemorySelection {
  return { memories: [], sources: { MODIFIED: 0, DELETED: 0, UNAVAILABLE: count, LATER: 0, UNVERIFIED: 0 } };
}
