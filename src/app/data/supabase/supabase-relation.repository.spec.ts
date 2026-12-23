import { describe, expect, it } from 'vitest';
import { relationHistory } from './supabase-relation.repository';

describe('relation metadata', () => {
  it('keeps only valid evolution entries', () => {
    const valid = { id: 'one', note: 'Se convierten en aliados.', createdAt: '2026-07-19T00:00:00.000Z' };
    expect(relationHistory({ history: [valid, null, { note: 'incompleta' }] })).toEqual([valid]);
  });

  it('returns an empty history for malformed metadata', () => {
    expect(relationHistory({ history: 'not-an-array' })).toEqual([]);
  });
});
