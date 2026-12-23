import { describe, expect, it, vi } from 'vitest';

import {
  ASSISTANT_CONTEXT_LIMIT,
  ASSISTANT_INSTRUCTION_LIMIT,
  ASSISTANT_SELECTION_LIMIT,
  WritingAssistantRequest,
  newAssistantRequestKey,
  normalizeAssistantRequest,
} from './writing-assistant.models';
import { assistantRequiresNetwork } from './writing-assistant.service';
import { GOLDEN_AI_CONTEXT_001 } from './musa-golden-contexts';

const request = (): WritingAssistantRequest => ({
  requestKey: 'request-12345678',
  action: 'IMPROVE',
  projectId: '11111111-1111-4111-8111-111111111111',
  documentId: '22222222-2222-4222-8222-222222222222',
  projectTitle: '  La obra  ',
  documentTitle: '  Capítulo  ',
  writingLocale: 'es-CO',
  documentText: 'x'.repeat(ASSISTANT_CONTEXT_LIMIT + 20),
  selectedText: 'y'.repeat(ASSISTANT_SELECTION_LIMIT + 20),
  instruction: 'z'.repeat(ASSISTANT_INSTRUCTION_LIMIT + 20),
  characterNames: Array.from({ length: 50 }, (_, index) => ` Persona ${index} `),
  locationNames: [' Biblioteca '],
  chapterTitles: [' Capítulo I '],
});

describe('normalizeAssistantRequest', () => {
  it('does not reintroduce future names or chapter titles through legacy header fields', () => {
    const context = structuredClone(GOLDEN_AI_CONTEXT_001);
    const input = { ...request(), action: 'DIALOGUE' as const,
      projectId: context.project.id, documentId: context.document.id,
      narrativeContext: context,
      characterNames: ['Personaje futuro'], locationNames: ['Lugar futuro'], chapterTitles: ['Final que revela el secreto'],
    };
    const before = JSON.stringify(input);
    const normalized = normalizeAssistantRequest(input);
    expect(normalized.characterNames).toEqual(['Elena', 'Carlos']);
    expect(normalized.locationNames).toEqual(['Biblioteca norte']);
    expect(normalized.chapterTitles).toEqual(['Capítulo 4']);
    expect(normalized.contextFingerprint).toBe(normalized.narrativeContext?.fingerprint);
    expect(JSON.stringify(input)).toBe(before);
  });
  it('limits context and trims names before crossing the network boundary', () => {
    const normalized = normalizeAssistantRequest(request());
    expect(normalized.documentText).toHaveLength(ASSISTANT_CONTEXT_LIMIT);
    expect(normalized.selectedText).toHaveLength(ASSISTANT_SELECTION_LIMIT);
    expect(normalized.instruction).toHaveLength(ASSISTANT_INSTRUCTION_LIMIT);
    expect(normalized.characterNames).toHaveLength(40);
    expect(normalized.projectTitle).toBe('La obra');
    expect(normalized.locationNames).toEqual(['Biblioteca']);
  });
});

describe('newAssistantRequestKey', () => {
  it('uses an idempotency key that changes for each proposal', () => {
    const randomUUID = vi.spyOn(crypto, 'randomUUID')
      .mockReturnValueOnce('11111111-1111-4111-8111-111111111111')
      .mockReturnValueOnce('22222222-2222-4222-8222-222222222222');
    expect(newAssistantRequestKey()).not.toBe(newAssistantRequestKey());
    randomUUID.mockRestore();
  });
});

describe('assistant connectivity policy', () => {
  it('fails before the provider call when offline without affecting the editor', () => {
    expect(assistantRequiresNetwork(false)).toBe(true);
    expect(assistantRequiresNetwork(true)).toBe(false);
  });
});
