import { describe, expect, it } from 'vitest';

import {
  type AssistantMemory,
  normalizeAssistantMemory,
  rankAssistantMemories,
} from './assistant-memory.models';

function memory(overrides: Partial<AssistantMemory>): AssistantMemory {
  return {
    id: 'memory-1',
    projectId: 'project-1',
    kind: 'SESSION_SUMMARY',
    memoryKey: 'session',
    summary: 'Resumen de la sesión',
    structuredData: {},
    sourceDocumentId: null,
    sourceEntityId: null,
    confidence: 1,
    fingerprint: 'fingerprint',
    status: 'ACTIVE',
    createdAt: '2026-09-10T10:00:00.000Z',
    updatedAt: '2026-09-10T10:00:00.000Z',
    ...overrides,
  };
}

describe('assistant memory contracts', () => {
  it('normalizes bounded values and creates deterministic fingerprints', () => {
    const input = {
      projectId: 'project-1',
      kind: 'STYLE_PREFERENCE' as const,
      memoryKey: `  ${'k'.repeat(180)}  `,
      summary: `  ${'s'.repeat(2_100)}  `,
      confidence: 3,
    };
    const first = normalizeAssistantMemory(input);
    const second = normalizeAssistantMemory(input);
    expect(first.memoryKey).toHaveLength(160);
    expect(first.summary).toHaveLength(2_000);
    expect(first.confidence).toBe(1);
    expect(first.fingerprint).toBe(second.fingerprint);
  });

  it('ranks matching and canon memories ahead of generic session notes', () => {
    const memories = [
      memory({ id: 'session', summary: 'La escena ocurre en un mercado.' }),
      memory({ id: 'canon', kind: 'CANON_DECISION', memoryKey: 'portales', summary: 'Los portales solo abren de noche.' }),
      memory({ id: 'project', kind: 'PROJECT_SUMMARY', summary: 'Fantasía urbana con portales nocturnos.' }),
    ];
    expect(rankAssistantMemories(memories, 'portal noche').map(item => item.id)).toEqual(['canon', 'project', 'session']);
  });

  it('never retrieves archived memories and obeys the requested cap', () => {
    const memories = [
      memory({ id: 'active-1' }),
      memory({ id: 'archived', status: 'ARCHIVED', kind: 'CANON_DECISION' }),
      memory({ id: 'active-2', updatedAt: '2026-09-11T10:00:00.000Z' }),
    ];
    expect(rankAssistantMemories(memories, '', 1).map(item => item.id)).toEqual(['active-2']);
  });

  it('drops oversized structured metadata instead of persisting hidden prose-sized payloads', () => {
    const normalized = normalizeAssistantMemory({
      projectId: 'project-1', kind: 'SESSION_SUMMARY', memoryKey: 'large', summary: 'Resumen',
      structuredData: { payload: 'x'.repeat(20_000) },
    });
    expect(normalized.structuredData).toEqual({ omitted: true, reason: 'STRUCTURED_DATA_LIMIT' });
  });
});
