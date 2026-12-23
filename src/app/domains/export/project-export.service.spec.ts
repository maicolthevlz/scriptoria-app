import { describe, expect, it } from 'vitest';
import { SupabaseProjectExportRepository } from '../../data/supabase/supabase-project-export.repository';

interface BatchResponse {
  data: unknown[] | null;
  error: unknown;
}

interface ExportBatchHarness {
  collect<T>(load: (from: number, to: number) => Promise<BatchResponse>): Promise<T[]>;
  collectByIds<T>(
    ids: readonly string[],
    load: (ids: readonly string[], from: number, to: number) => Promise<BatchResponse>,
  ): Promise<T[]>;
}

function batchHarness(): ExportBatchHarness {
  return new SupabaseProjectExportRepository() as unknown as ExportBatchHarness;
}

describe('SupabaseProjectExportRepository batching', () => {
  it('keeps requesting ranges until a page is smaller than 1,000 rows', async () => {
    const service = batchHarness();
    const ranges: [number, number][] = [];

    const result = await service.collect<number>(async (from, to) => {
      ranges.push([from, to]);
      return {
        data: from === 0 ? Array.from({ length: 1_000 }, (_, index) => index) : [1_000, 1_001],
        error: null,
      };
    });

    expect(result).toHaveLength(1_002);
    expect(ranges).toEqual([[0, 999], [1_000, 1_999]]);
  });

  it('deduplicates and splits dependent ids into bounded query groups', async () => {
    const service = batchHarness();
    const groups: number[] = [];
    const ids = [...Array.from({ length: 205 }, (_, index) => `id-${index}`), 'id-0'];

    await service.collectByIds(ids, async (group) => {
      groups.push(group.length);
      return { data: [], error: null };
    });

    expect(groups).toEqual([100, 100, 5]);
  });
});
