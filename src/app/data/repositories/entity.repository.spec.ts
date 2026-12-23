import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENTITY_PAGE_SIZE,
  MAX_ENTITY_PAGE_SIZE,
  isEntityDataPatch,
  normalizeEntityPagination,
  resolveEntityStatusFilter,
} from './entity.repository';

describe('normalizeEntityPagination', () => {
  it('uses a safe default range with one look-ahead row', () => {
    expect(normalizeEntityPagination()).toEqual({
      page: 0,
      pageSize: DEFAULT_ENTITY_PAGE_SIZE,
      from: 0,
      to: DEFAULT_ENTITY_PAGE_SIZE,
    });
  });

  it('caps page size and creates deterministic page offsets', () => {
    expect(normalizeEntityPagination(2, 200)).toEqual({
      page: 2,
      pageSize: MAX_ENTITY_PAGE_SIZE,
      from: 100,
      to: 150,
    });
  });

  it('normalizes invalid and fractional values instead of producing invalid ranges', () => {
    expect(normalizeEntityPagination(-1, 0)).toEqual({ page: 0, pageSize: 1, from: 0, to: 1 });
    expect(normalizeEntityPagination(1.5, Number.NaN)).toEqual({
      page: 0,
      pageSize: DEFAULT_ENTITY_PAGE_SIZE,
      from: 0,
      to: DEFAULT_ENTITY_PAGE_SIZE,
    });
  });

  it('rejects ranges that overflow safe integers', () => {
    expect(() => normalizeEntityPagination(Number.MAX_SAFE_INTEGER, MAX_ENTITY_PAGE_SIZE)).toThrow(RangeError);
  });
});

describe('entity query integrity helpers', () => {
  it('defaults to active entities and keeps an explicit trash filter', () => {
    expect(resolveEntityStatusFilter({})).toBe('ACTIVE');
    expect(resolveEntityStatusFilter({ status: 'TRASHED', includeArchived: true })).toBe('TRASHED');
  });

  it('retains the legacy non-trashed mode only when explicitly requested', () => {
    expect(resolveEntityStatusFilter({ includeArchived: true })).toBe('NON_TRASHED');
  });

  it('accepts JSON object patches and rejects non-object shapes', () => {
    expect(isEntityDataPatch({ identity: { age: 32 } })).toBe(true);
    expect(isEntityDataPatch([])).toBe(false);
    expect(isEntityDataPatch(null)).toBe(false);
  });
});
