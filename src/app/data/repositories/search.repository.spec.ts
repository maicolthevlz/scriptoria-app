import { describe, expect, it } from 'vitest';
import { normalizeSearchPagination, searchFilterValue } from './search.repository';

describe('search repository helpers', () => {
  it('normalizes and caps pagination', () => {
    expect(normalizeSearchPagination(-2, 500)).toEqual({ page: 0, pageSize: 50, from: 0, scanEnd: 50 });
    expect(normalizeSearchPagination(2, 10)).toEqual({ page: 2, pageSize: 10, from: 20, scanEnd: 30 });
  });

  it('escapes wildcard characters and neutralizes filter separators', () => {
    expect(searchFilterValue('  10%, foo_(bar).baz  ')).toBe('10\\%  foo\\_ bar  baz');
  });
});
