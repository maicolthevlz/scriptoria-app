import { describe, expect, it, vi } from 'vitest';
import { ClientReadCacheService } from './client-read-cache.service';

describe('ClientReadCacheService', () => {
  it('evicts old entries during navigation and releases invalidation metadata on logout', async () => {
    const cache = new ClientReadCacheService();
    for (let index = 0; index < 1_000; index++) {
      await cache.getOrLoad(`project:${index}`, async () => index, { scope: 'project', ttlMs: 60_000 });
      cache.invalidate(`other:${index}`);
    }
    const firstLoader = vi.fn(async () => 'reloaded');
    await expect(cache.getOrLoad('project:0', firstLoader, { scope: 'project', ttlMs: 60_000 }))
      .resolves.toBe('reloaded');
    expect(firstLoader).toHaveBeenCalledOnce();
    cache.clear();
    const internals = cache as unknown as { values: Map<string, unknown>; generations?: Map<string, unknown> };
    expect(internals.values.size).toBe(0);
    expect(internals.generations?.size ?? 0).toBe(0);
  });

  it('cannot repopulate a logged-out cache after a new request for the same key finishes', async () => {
    const cache = new ClientReadCacheService();
    let release!: (value: string) => void;
    const old = cache.getOrLoad('project:one', () => new Promise<string>(resolve => { release = resolve; }), {
      scope: 'project', ttlMs: 60_000,
    });
    cache.clear();
    await cache.getOrLoad('project:one', async () => 'new account', { scope: 'project', ttlMs: 60_000 });
    release('old account');
    await old;
    expect(await cache.getOrLoad('project:one', async () => 'wrong', { scope: 'project', ttlMs: 60_000 }))
      .toBe('new account');
  });

  it('does not serialize a full snapshot merely to record cache metrics', async () => {
    const cache = new ClientReadCacheService();
    const toJSON = vi.fn(() => ({ manuscript: 'large' }));
    const value = { toJSON };
    expect(await cache.getOrLoad('project:large', async () => value, { scope: 'project', ttlMs: 1000 })).toBe(value);
    expect(toJSON).not.toHaveBeenCalled();
    expect(cache.metrics().project.lastPayloadBytes).toBeNull();
  });

  it('prunes expired entries and keeps recently read entries when evicting', async () => {
    const cache = new ClientReadCacheService();
    let now = 1000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      await cache.getOrLoad('expired', async () => 'gone', { scope: 'project', ttlMs: 10 });
      now += 11;
      for (let i = 0; i < 64; i++) await cache.getOrLoad(`p:${i}`, async () => i, { scope: 'project', ttlMs: 1000 });
      await cache.getOrLoad('p:0', async () => -1, { scope: 'project', ttlMs: 1000 });
      await cache.getOrLoad('next', async () => 100, { scope: 'project', ttlMs: 1000 });
      expect(await cache.getOrLoad('p:0', async () => -1, { scope: 'project', ttlMs: 1000 })).toBe(0);
      expect(await cache.getOrLoad('p:1', async () => 'evicted', { scope: 'project', ttlMs: 1000 })).toBe('evicted');
      expect(await cache.getOrLoad('expired', async () => 'fresh', { scope: 'project', ttlMs: 1000 })).toBe('fresh');
    } finally { clock.mockRestore(); }
  });

  it('allows explicit payload measurement without changing returned data', async () => {
    const cache = new ClientReadCacheService();
    const value = { id: 'one' };
    await cache.getOrLoad('p', async () => value, { scope: 'project', ttlMs: 1000, measurePayload: true });
    expect(cache.metrics().project.lastPayloadBytes).toBe(new TextEncoder().encode(JSON.stringify(value)).byteLength);
  });

  it('deduplicates simultaneous reads and serves the fresh value from cache', async () => {
    const cache = new ClientReadCacheService();
    let resolve!: (value: { id: string }) => void;
    const loader = vi.fn(() => new Promise<{ id: string }>((done) => { resolve = done; }));

    const first = cache.getOrLoad('project:one:dashboard', loader, { scope: 'project', ttlMs: 1_000 });
    const second = cache.getOrLoad('project:one:dashboard', loader, { scope: 'project', ttlMs: 1_000 });
    resolve({ id: 'one' });

    await expect(Promise.all([first, second])).resolves.toEqual([{ id: 'one' }, { id: 'one' }]);
    await expect(cache.getOrLoad('project:one:dashboard', loader, { scope: 'project', ttlMs: 1_000 }))
      .resolves.toEqual({ id: 'one' });

    expect(loader).toHaveBeenCalledTimes(1);
    expect(cache.metrics().project).toMatchObject({ requests: 1, deduplicated: 1, cacheHits: 1 });
  });

  it('does not allow a request invalidated in flight to repopulate stale data', async () => {
    const cache = new ClientReadCacheService();
    let resolve!: (value: string) => void;
    const first = cache.getOrLoad('home:reader', () => new Promise<string>((done) => { resolve = done; }), {
      scope: 'home', ttlMs: 1_000,
    });

    cache.invalidate('home:reader');
    resolve('stale');
    await expect(first).resolves.toBe('stale');

    const freshLoader = vi.fn(async () => 'fresh');
    await expect(cache.getOrLoad('home:reader', freshLoader, { scope: 'home', ttlMs: 1_000 }))
      .resolves.toBe('fresh');
    expect(freshLoader).toHaveBeenCalledOnce();
  });

  it('starts a fresh read after invalidation even while the old read is still pending', async () => {
    const cache = new ClientReadCacheService();
    let resolveStale!: (value: string) => void;
    const oldRead = cache.getOrLoad('project:one:compiler', () => new Promise<string>(resolve => { resolveStale = resolve; }), {
      scope: 'project', ttlMs: 1_000,
    });
    cache.invalidate('project:one:compiler');
    const freshLoader = vi.fn(async () => 'fresh');
    await expect(cache.getOrLoad('project:one:compiler', freshLoader, { scope: 'project', ttlMs: 1_000 })).resolves.toBe('fresh');
    resolveStale('stale');
    await expect(oldRead).resolves.toBe('stale');
    await expect(cache.getOrLoad('project:one:compiler', async () => 'wrong', { scope: 'project', ttlMs: 1_000 })).resolves.toBe('fresh');
    expect(freshLoader).toHaveBeenCalledOnce();
  });

  it('does not let a non-forced in-flight read satisfy a forced refresh', async () => {
    const cache = new ClientReadCacheService();
    let resolveOld!: (value: string) => void;
    const old = cache.getOrLoad('project:one:compiler', () => new Promise<string>(resolve => { resolveOld = resolve; }), {
      scope: 'project', ttlMs: 1_000,
    });
    const forced = cache.getOrLoad('project:one:compiler', async () => 'forced', { scope: 'project', ttlMs: 1_000, force: true });
    await expect(forced).resolves.toBe('forced');
    resolveOld('old');
    await expect(old).resolves.toBe('old');
    await expect(cache.getOrLoad('project:one:compiler', async () => 'wrong', { scope: 'project', ttlMs: 1_000 })).resolves.toBe('forced');
  });

  it('records one Home read-model miss followed by a cache hit', async () => {
    const cache = new ClientReadCacheService();
    const loader = vi.fn(async () => ({ projects: [{ id: 'project-a' }], openFindingCount: 2 }));

    await cache.getOrLoad('home:user-a:read-model:12', loader, { scope: 'home', ttlMs: 1_000 });
    await cache.getOrLoad('home:user-a:read-model:12', loader, { scope: 'home', ttlMs: 1_000 });

    expect(loader).toHaveBeenCalledOnce();
    expect(cache.metrics().home).toMatchObject({ requests: 1, cacheHits: 1, deduplicated: 0 });
  });
});
