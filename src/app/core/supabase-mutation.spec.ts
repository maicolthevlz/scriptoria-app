import { describe, expect, it } from 'vitest';
import { requireMutationRow } from './supabase-mutation';

describe('requireMutationRow', () => {
  it('returns the row that PostgREST confirms was mutated', () => {
    expect(requireMutationRow({ data: { id: 'row-id' }, error: null }, 'missing')).toEqual({
      id: 'row-id',
    });
  });

  it('preserves the original Supabase error', () => {
    const error = { code: '42501', message: 'permission denied' };
    try {
      requireMutationRow({ data: null, error }, 'missing');
      throw new Error('Expected the mutation helper to throw.');
    } catch (caught) {
      expect(caught).toBe(error);
    }
  });

  it('does not report success when RLS or a stale id matched no row', () => {
    expect(() => requireMutationRow({ data: null, error: null }, 'No se aplicó.'))
      .toThrow('No se aplicó.');
  });
});
