import { describe, expect, it } from 'vitest';

import { ContinuityContext } from '../continuity/continuity.models';
import { compileStoryFoundation } from './story-compiler.engine';

describe('Story Compiler Phase 6 hostile corpus', () => {
  it('survives 160 deterministic generated worlds with dangling and cyclic data', () => {
    for (let seed = 1; seed <= 160; seed += 1) {
      const context = generatedWorld(seed);
      const before = JSON.stringify(context);
      const build = compileStoryFoundation({
        projectId: `fuzz-${seed}`,
        context,
        now: '2026-09-09T00:00:00Z',
      });

      expect(build.manifest.projectId).toBe(`fuzz-${seed}`);
      expect(build.findings.length).toBeLessThanOrEqual(5_000);
      expect(new Set(build.findings.map(item => item.fingerprint)).size)
        .toBe(build.findings.length);
      expect(JSON.stringify(context)).toBe(before);
    }
  }, 30_000);

  it('never copies a manuscript excerpt into a build or its evidence', () => {
    const privateSentence = 'SENTINEL_PRIVATE_MANUSCRIPT_7841';
    const context: ContinuityContext = {
      documents: [{ id: 'chapter', title: 'Capítulo', order: 1, wordCount: 4 }],
      entities: [{
        id: 'character', name: 'Ariadna', typeKey: 'CHARACTER',
        enumeratedFields: [{
          fieldKey: 'eyes', label: 'Ojos', value: 'verdes', vocabulary: ['verdes', 'azules'],
        }],
      }],
      mentions: [{
        documentId: 'chapter', entityId: 'character',
        excerpts: [`${privateSentence}: Ariadna tiene ojos azules.`],
      }],
      events: [], threads: [],
    };

    const build = compileStoryFoundation({
      projectId: 'privacy', context, now: '2026-09-09T00:00:00Z',
    });
    expect(build.findings.length).toBeGreaterThan(0);
    expect(JSON.stringify(build)).not.toContain(privateSentence);
    expect(build.findings.some(item => item.evidence.some(evidence => evidence.excerptHash)))
      .toBe(true);
  });

  it('is reproducible for the same seed and invariant under collection rotation', () => {
    for (const seed of [7, 31, 97, 211, 997]) {
      const context = generatedWorld(seed);
      const expected = compileStoryFoundation({
        projectId: 'property', context, now: '2026-09-09T00:00:00Z',
      });
      const rotated: ContinuityContext = {
        documents: rotate(context.documents, seed),
        entities: rotate(context.entities, seed * 3),
        mentions: rotate(context.mentions, seed * 5),
        events: rotate(context.events, seed * 7),
        threads: rotate(context.threads, seed * 11),
      };
      const actual = compileStoryFoundation({
        projectId: 'property', context: rotated, now: '2026-09-09T00:00:00Z',
      });
      expect(actual.findings.map(item => item.fingerprint).sort())
        .toEqual(expected.findings.map(item => item.fingerprint).sort());
    }
  });
});

function generatedWorld(seed: number): ContinuityContext {
  const random = seeded(seed);
  const size = 8 + Math.floor(random() * 28);
  const documents = Array.from({ length: size }, (_, index) => ({
    id: `d-${index}`,
    title: index % 9 === 0 ? `夢 / Capítulo ${index} 👁️` : `Capítulo ${index}`,
    order: index,
    wordCount: Math.floor(random() * 2_000),
  }));
  const entities = Array.from({ length: size * 2 }, (_, index) => ({
    id: `e-${index}`,
    name: index % 13 === 0 ? 'Álex' : `Entidad ${index}`,
    aliases: Array.from({ length: index % 17 === 0 ? 120 : 2 }, (__, alias) => `Alias ${index}-${alias}`),
    typeKey: index % 5 === 0 ? 'OBJECT' : 'CHARACTER',
    enumeratedFields: index % 11 === 0
      ? [{ fieldKey: 'state', label: 'Estado', value: 'activo', vocabulary: ['activo', 'roto'] }]
      : [],
  }));
  const mentions = entities.flatMap((entity, index) => [
    {
      documentId: documents[index % documents.length]!.id,
      entityId: entity.id,
      excerpts: index % 11 === 0 ? [`${entity.name} figura como roto.`] : undefined,
    },
    ...(index % 19 === 0
      ? [{ documentId: 'dangling-document', entityId: 'dangling-entity' }]
      : []),
  ]);
  const events = documents.map((document, index) => ({
    id: `event-${index}`,
    title: `Evento ${index}`,
    sortValue: index % 7 === 0 ? null : index + random(),
    documentId: document.id,
    roles: index % 6 === 0 && entities[index]
      ? { [entities[index]!.id]: index % 12 === 0 ? 'MUERE' : 'PARTICIPA' }
      : {},
  }));
  const threads = Array.from({ length: Math.max(1, Math.floor(size / 6)) }, (_, index) => ({
    id: `thread-${index}`,
    name: `Hilo ${index}`,
    entityIds: [
      entities[index]!.id,
      entities[(index + 1) % entities.length]!.id,
      ...(index % 3 === 0 ? ['dangling-entity'] : []),
    ],
  }));
  return { documents, entities, mentions, events, threads };
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function rotate<T>(values: readonly T[], amount: number): T[] {
  if (!values.length) return [];
  const pivot = Math.abs(amount) % values.length;
  return [...values.slice(pivot), ...values.slice(0, pivot)];
}
