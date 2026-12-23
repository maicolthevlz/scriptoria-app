import { describe, expect, it } from 'vitest';

import { normalizeSnapshot } from './supabase-continuity.repository';

/**
 * `continuity_snapshot` builds its keys by hand with `jsonb_build_object`, so
 * nothing on the SQL side is checked against the TypeScript interfaces. This
 * is the guard on that seam: a renamed column has to cost one empty section,
 * never a page of `undefined` and rules that quietly stop firing.
 */

describe('reading the snapshot defensively', () => {
  it('survives anything that is not a snapshot', () => {
    for (const value of [null, undefined, 0, 'nope', [], { documents: 'no' }]) {
      const result = normalizeSnapshot(value);
      expect(result.documents).toEqual([]);
      expect(result.entities).toEqual([]);
      expect(result.mentions).toEqual([]);
    }
  });

  it('keeps what is well formed and drops the rest', () => {
    const result = normalizeSnapshot({
      documents: [
        { id: 'c1', title: 'Capítulo 1', order: 1, wordCount: 900 },
        { id: 'c2', title: 'Capítulo 2', order: 2 },
        { title: 'sin id', order: 3 },
      ],
      entities: [{ id: 'e1', name: 'Elena', typeKey: 'CHARACTER', enumeratedFields: [] }],
    });

    expect(result.documents).toHaveLength(2);
    expect(result.documents[1].wordCount).toBe(0);
    expect(result.entities).toHaveLength(1);
  });

  it('drops a chapter with no position instead of guessing one', () => {
    // Position drives every gap rule. Zero would bunch them at the start and
    // NaN would poison the sort comparator, so neither fallback is safe.
    const result = normalizeSnapshot({
      documents: [
        { id: 'c1', title: 'Capítulo 1', order: 1 },
        { id: 'c2', title: 'Sin posición', order: null },
        { id: 'c3', title: 'Posición rara', order: 'segunda' },
      ],
    });
    expect(result.documents.map(document => document.id)).toEqual(['c1']);
  });

  it('ignores a field that cannot be contradicted', () => {
    // One accepted value leaves nothing for the prose to disagree with, and a
    // missing value leaves nothing to compare against.
    const result = normalizeSnapshot({
      entities: [{
        id: 'e1', name: 'Elena', typeKey: 'CHARACTER',
        enumeratedFields: [
          { fieldKey: 'ojos', label: 'Ojos', value: 'verdes', vocabulary: ['verdes', 'azules'] },
          { fieldKey: 'pelo', label: 'Pelo', value: 'negro', vocabulary: ['negro'] },
          { fieldKey: 'voz', label: 'Voz', value: '', vocabulary: ['grave', 'aguda'] },
        ],
      }],
    });
    expect(result.entities[0].enumeratedFields.map(field => field.fieldKey)).toEqual(['ojos']);
  });

  it('omits excerpts rather than carrying an empty list', () => {
    // The contradiction rule reads `excerpts` as "is there prose to check";
    // an empty array would answer yes and then find nothing.
    const result = normalizeSnapshot({
      mentions: [
        { documentId: 'c1', entityId: 'e1', excerpts: [] },
        { documentId: 'c2', entityId: 'e1', excerpts: ['Sus ojos azules.'] },
        { entityId: 'e1' },
      ],
    });
    expect(result.mentions).toHaveLength(2);
    expect(result.mentions[0].excerpts).toBeUndefined();
    expect(result.mentions[1].excerpts).toEqual(['Sus ojos azules.']);
  });

  it('keeps only the roles that say something', () => {
    const result = normalizeSnapshot({
      events: [{ id: 'ev1', title: 'La caída', sortValue: 5, documentId: 'c4', roles: { e1: 'MUERE', e2: null } }],
    });
    expect(result.events[0].roles).toEqual({ e1: 'MUERE' });
  });

  it('falls back to a readable name rather than an empty one', () => {
    const result = normalizeSnapshot({
      entities: [{ id: 'e1', typeKey: 'CHARACTER' }],
      threads: [{ id: 't1', entityIds: ['e1'] }],
      events: [{ id: 'ev1' }],
    });
    expect(result.entities[0].name).toBe('Sin nombre');
    expect(result.threads[0].name).toBe('Trama sin título');
    expect(result.events[0].title).toBe('Evento sin título');
    expect(result.events[0].sortValue).toBeNull();
  });
});
