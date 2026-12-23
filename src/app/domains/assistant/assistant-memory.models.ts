import { stableHash } from '../story-compiler/story-fingerprint';

export type AssistantMemoryKind =
  | 'PROJECT_SUMMARY'
  | 'ARC_SUMMARY'
  | 'CHAPTER_SUMMARY'
  | 'SCENE_SUMMARY'
  | 'COMPILER_STATE'
  | 'CANON_DECISION'
  | 'STYLE_PREFERENCE'
  | 'ENTITY_NOTE'
  | 'OPEN_QUESTION'
  | 'SESSION_SUMMARY';

export type AssistantMemoryStatus = 'ACTIVE' | 'ARCHIVED';

export interface AssistantMemory {
  readonly id: string;
  readonly projectId: string;
  readonly kind: AssistantMemoryKind;
  readonly memoryKey: string;
  readonly summary: string;
  readonly structuredData: Readonly<Record<string, unknown>>;
  readonly sourceDocumentId: string | null;
  readonly sourceEntityId: string | null;
  readonly confidence: number;
  readonly fingerprint: string;
  readonly status: AssistantMemoryStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UpsertAssistantMemory {
  readonly projectId: string;
  readonly kind: AssistantMemoryKind;
  readonly memoryKey: string;
  readonly summary: string;
  readonly structuredData?: Readonly<Record<string, unknown>>;
  readonly sourceDocumentId?: string | null;
  readonly sourceEntityId?: string | null;
  readonly confidence?: number;
}

export function normalizeAssistantMemory(input: UpsertAssistantMemory): UpsertAssistantMemory & { readonly fingerprint: string } {
  const normalized = {
    ...input,
    memoryKey: input.memoryKey.trim().slice(0, 160),
    summary: input.summary.trim().slice(0, 2_000),
    structuredData: boundedStructuredData(input.structuredData),
    sourceDocumentId: input.sourceDocumentId ?? null,
    sourceEntityId: input.sourceEntityId ?? null,
    confidence: Math.min(1, Math.max(0, input.confidence ?? 1)),
  };
  return { ...normalized, fingerprint: stableHash(normalized) };
}

/** Recompute the content hash on reads; the stored hash is not trusted as proof. */
export function assistantMemoryFingerprintMatches(memory: AssistantMemory): boolean {
  const normalized = normalizeAssistantMemory({
    projectId: memory.projectId,
    kind: memory.kind,
    memoryKey: memory.memoryKey,
    summary: memory.summary,
    structuredData: memory.structuredData,
    sourceDocumentId: memory.sourceDocumentId,
    sourceEntityId: memory.sourceEntityId,
    confidence: memory.confidence,
  });
  return normalized.fingerprint === memory.fingerprint;
}

function boundedStructuredData(value: Readonly<Record<string, unknown>> | undefined): Readonly<Record<string, unknown>> {
  if (!value) return {};
  try {
    const serialized = JSON.stringify(value);
    return serialized.length <= 16_000 ? value : { omitted: true, reason: 'STRUCTURED_DATA_LIMIT' };
  } catch {
    return { omitted: true, reason: 'NON_SERIALIZABLE_DATA' };
  }
}

export function rankAssistantMemories(memories: readonly AssistantMemory[], query: string, limit = 12): AssistantMemory[] {
  const terms = normalizedTerms(query);
  return memories
    .filter(memory => memory.status === 'ACTIVE')
    .map(memory => ({ memory, score: memoryScore(memory, terms) }))
    .sort((left, right) => right.score - left.score || right.memory.updatedAt.localeCompare(left.memory.updatedAt))
    .slice(0, Math.max(0, limit))
    .map(item => item.memory);
}

function memoryScore(memory: AssistantMemory, terms: readonly string[]): number {
  const haystack = `${memory.memoryKey} ${memory.summary} ${JSON.stringify(memory.structuredData)}`.toLocaleLowerCase('es');
  const matches = terms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0);
  const kindWeight = memory.kind === 'CANON_DECISION' ? 5
    : memory.kind === 'COMPILER_STATE' ? 4
      : memory.kind === 'PROJECT_SUMMARY' || memory.kind === 'ARC_SUMMARY' || memory.kind === 'CHAPTER_SUMMARY' ? 3 : 1;
  return matches * 10 + kindWeight + memory.confidence;
}

function normalizedTerms(value: string): string[] {
  return [...new Set(value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/gu, '').split(/[^a-z0-9_]+/gu).filter(term => term.length >= 3))].slice(0, 30);
}
