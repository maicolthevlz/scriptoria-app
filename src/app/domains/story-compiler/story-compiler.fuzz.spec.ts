import { describe, expect, it } from 'vitest';

import { ContinuityContext } from '../continuity/continuity.models';
import { compileStoryFoundation } from './story-compiler.engine';

describe('Story Compiler defensive corpus', () => {
  it.each([
    'historia vacía',
    'unicode y nombres iguales',
    'referencias colgantes',
    'fechas desconocidas',
  ])('does not crash with %s', (_caseName) => {
    const context = oddContext(_caseName);
    expect(() => compileStoryFoundation({
      projectId: 'fuzz-project', context, now: '2026-09-08T00:00:00Z',
    })).not.toThrow();
  });

  it('is invariant under deterministic pseudo-random input permutations', () => {
    const base = generatedContext(48);
    const expected = compileStoryFoundation({ projectId: 'property', context: base, now: '2026-09-08T00:00:00Z' });
    let seed = 941;
    for (let run = 0; run < 40; run += 1) {
      seed = (seed * 48271) % 0x7fffffff;
      const permuted: ContinuityContext = {
        documents: rotate(base.documents, seed),
        entities: rotate(base.entities, seed * 3),
        mentions: rotate(base.mentions, seed * 5),
        events: rotate(base.events, seed * 7),
        threads: rotate(base.threads, seed * 11),
      };
      const actual = compileStoryFoundation({ projectId: 'property', context: permuted, now: '2026-09-08T00:00:00Z' });
      expect(actual.findings.map(finding => finding.fingerprint).sort())
        .toEqual(expected.findings.map(finding => finding.fingerprint).sort());
    }
  });
});

function oddContext(caseName: string): ContinuityContext {
  if (caseName === 'historia vacía') return { documents: [], entities: [], mentions: [], events: [], threads: [] };
  return {
    documents: [{ id: 'café-📚', title: '梦 / Sueño', order: 1, wordCount: 0 }],
    entities: [
      { id: 'same', name: 'Álex', typeKey: 'CHARACTER', enumeratedFields: [] },
      { id: 'same', name: 'Álex', typeKey: 'CHARACTER', enumeratedFields: [] },
    ],
    mentions: [{ documentId: 'missing-document', entityId: 'missing-entity', excerpts: [''] }],
    events: [{ id: 'event', title: '', sortValue: null, documentId: null, roles: { same: 'visión' } }],
    threads: [{ id: 'loop', name: '∞', entityIds: ['missing-entity', 'same'] }],
  };
}

function generatedContext(size: number): ContinuityContext {
  const documents = Array.from({ length: size }, (_, index) => ({
    id: `c${index}`, title: `Capítulo ${index}`, order: index, wordCount: 700,
  }));
  const entities = Array.from({ length: size }, (_, index) => ({
    id: `e${index}`, name: `Personaje ${index}`, typeKey: 'CHARACTER', enumeratedFields: [],
  }));
  return {
    documents,
    entities,
    mentions: entities.flatMap((entity, index) => [
      { documentId: documents[index]!.id, entityId: entity.id },
      { documentId: documents[(index + 1) % size]!.id, entityId: entity.id },
    ]),
    events: [],
    threads: [],
  };
}

function rotate<T>(values: readonly T[], amount: number): T[] {
  if (!values.length) return [];
  const pivot = Math.abs(amount) % values.length;
  return [...values.slice(pivot), ...values.slice(0, pivot)];
}
