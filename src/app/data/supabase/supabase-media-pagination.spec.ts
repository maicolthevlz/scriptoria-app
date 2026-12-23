import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@angular/compiler';
import {Injector,runInInjectionContext} from '@angular/core';
import { SupabaseMediaRepository } from './supabase-media.repository';

const mock = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../core/services', () => ({ supabase: mock, SessionService: class {}, logSupabaseError: vi.fn() }));

const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const uuid = (index: number) => `bbbbbbbb-bbbb-4bbb-8bbb-${index.toString().padStart(12, '0')}`;

describe('media gallery pagination', () => {
  let rows: Record<string, unknown>[];
  let failurePage: number;
  let pageCalls: number;
  let activeWrites: number;
  let peakWrites: number;
  let failWriteId: string | null;
  const invalidation = { projectChanged: vi.fn() };
  const storage = { resolveReadUrls: vi.fn(async (targets: { id: string }[]) => {
    if (targets.length > 100) throw new Error('server read-url batch limit');
    return new Map(targets.map(target => [target.id, `signed:${target.id}`]));
  }) };
  const repo = () => runInInjectionContext(Injector.create({providers:[]}),()=>new SupabaseMediaRepository({} as never, invalidation as never, storage as never, {} as never));

  beforeEach(() => {
    vi.clearAllMocks();
    mock.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
    failurePage = -1;
    pageCalls = 0;
    activeWrites = 0;
    peakWrites = 0;
    failWriteId = null;
    rows = Array.from({ length: 205 }, (_, index) => ({
      id: uuid(index + 1), project_id: projectId, entity_id: null, document_id: null,
      storage_bucket: 'project-media', storage_provider: 'R2', storage_path: null,
      object_key: `private/${index}`, mime_type: 'image/webp', size_bytes: 100,
      category: 'OTHER', sort_order: 205 - index, metadata: {},
      created_at: '2026-10-07T00:00:00Z', updated_at: '2026-10-07T00:00:00Z',
    }));
    mock.from.mockImplementation(() => {
      let cursor = '';
      let pageLimit = 1000;
      const filters: ((row: Record<string, unknown>) => boolean)[] = [];
      const order: string[] = [];
      let patch: Record<string, unknown> | null = null;
      const write = async () => {
        activeWrites++;
        peakWrites = Math.max(peakWrites, activeWrites);
        await new Promise(resolve => setTimeout(resolve, 0));
        activeWrites--;
        const row = rows.find(row => filters.every(test => test(row)));
        if (row?.id === failWriteId) { failWriteId = null; throw new Error('write interrupted'); }
        if (row) Object.assign(row, patch);
        return { data: row ? { id: row.id } : null, error: null };
      };
      const query = {
        update: (value: Record<string, unknown>) => { patch = value; return query; },
        maybeSingle: () => write(),
        select: () => query,
        eq: (key: string, value: unknown) => { filters.push(row => row[key] === value); return query; },
        is: (key: string, value: unknown) => { filters.push(row => row[key] === value); return query; },
        in: (key: string, values: unknown[]) => { filters.push(row => values.includes(row[key])); return query; },
        gt: (_key: string, value: string) => { cursor = value; return query; },
        limit: (value: number) => { pageLimit = value; return query; },
        order: (key: string) => { order.push(key); return query; },
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
          if (patch) return write().then(resolve, reject);
          pageCalls++;
          const data = rows.filter(row => String(row.id) > cursor && filters.every(test => test(row)))
            .sort((a, b) => {
              for (const key of order) {
                if (a[key] !== b[key]) return a[key]! < b[key]! ? -1 : 1;
              }
              return 0;
            }).slice(0, Math.min(pageLimit, 37)).map(row => ({ ...row })); // Simulate a serialized response and lower server cap.
          return Promise.resolve(pageCalls === failurePage
            ? { data: null, error: new Error('page unavailable') }
            : { data, error: null }).then(resolve, reject);
        },
      };
      return query;
    });
  });

  it('returns every row despite a lower server cap, preserving gallery order and bounded signing', async () => {
    const assets = await repo().list({ projectId });
    expect(assets).toHaveLength(205);
    expect(new Set(assets.map(asset => asset.id)).size).toBe(205);
    expect(assets[0].id).toBe(uuid(205));
    expect(assets[204].id).toBe(uuid(1));
    expect(assets.every(asset => asset.signedUrl === `signed:${asset.id}`)).toBe(true);
    expect(pageCalls).toBe(7);
    expect(storage.resolveReadUrls.mock.calls.every(([targets]) => targets.length <= 100)).toBe(true);
  });

  it('preserves project, category and entity filters on every page', async () => {
    const entityId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    rows.forEach((row, index) => { row.entity_id = index % 2 ? entityId : null; });
    rows.push({ ...rows[1], id: uuid(999), project_id: 'other' });
    const assets = await repo().list({ projectId, entityId, category: 'OTHER' });
    expect(assets).toHaveLength(102);
    expect(assets.every(asset => asset.projectId === projectId && asset.entityId === entityId)).toBe(true);
  });

  it('rejects a failed later page instead of returning a complete-looking partial gallery', async () => {
    failurePage = 2;
    await expect(repo().list({ projectId })).rejects.toThrow('page unavailable');
  });

  it('reorders a paginated gallery with at most eight simultaneous writes', async () => {
    const ids = rows.map(row => String(row.id));
    await repo().reorder({ projectId, orderedMediaIds: ids });
    expect(rows.map(row => row.sort_order)).toEqual(ids.map((_, index) => index));
    expect(peakWrites).toBe(8);
    expect(invalidation.projectChanged).toHaveBeenCalledWith(projectId);
  });

  it('uses one atomic request without reads or per-image writes on migrated servers', async () => {
    const ids = rows.map(row => String(row.id));
    mock.rpc.mockResolvedValueOnce({ data: ids.length, error: null });
    await repo().reorder({ projectId, orderedMediaIds: ids });
    expect(mock.rpc).toHaveBeenCalledWith('reorder_media_gallery', {
      target_project_id: projectId, ordered_media_ids: ids,
      target_entity_id: null, target_document_id: null,
    });
    expect(mock.from).not.toHaveBeenCalled();
    expect(invalidation.projectChanged).toHaveBeenCalledWith(projectId);
  });

  it.each(['42501', '22023', '57014'])('does not bypass atomic failure %s with client writes', async code => {
    mock.rpc.mockResolvedValueOnce({ data: null, error: { code } });
    await expect(repo().reorder({ projectId, orderedMediaIds: [uuid(1)] })).rejects.toEqual({ code });
    expect(mock.from).not.toHaveBeenCalled();
    expect(invalidation.projectChanged).not.toHaveBeenCalled();
  });

  it('rejects an unconfirmed atomic result', async () => {
    mock.rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(repo().reorder({ projectId, orderedMediaIds: [uuid(1)] })).rejects.toThrow('confirmar');
    expect(mock.from).not.toHaveBeenCalled();
    expect(invalidation.projectChanged).not.toHaveBeenCalled();
  });

  it('awaits failed writes before bounded compensation and never reports success', async () => {
    const original = rows.map(row => row.sort_order);
    failWriteId = uuid(15);
    await expect(repo().reorder({ projectId, orderedMediaIds: rows.map(row => String(row.id)) }))
      .rejects.toThrow('write interrupted');
    expect(rows.map(row => row.sort_order)).toEqual(original);
    expect(peakWrites).toBe(8);
    expect(activeWrites).toBe(0);
    expect(invalidation.projectChanged).not.toHaveBeenCalled();
  });
});
