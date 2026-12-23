import { describe, expect, it } from 'vitest';

import {
  MediaProviderStorageAdapter,
  MediaStorageProvider,
  MediaStorageTarget,
  StorageUnavailable,
  StoredObject,
  StoreMediaObjectInput,
} from '../../domains/media/media-storage.port';
import { MediaStorageRouter } from './media-storage.router';
import { R2MediaStorageAdapter } from './r2-media-storage.adapter';
import { SupabaseMediaStorageAdapter } from './supabase-media-storage.adapter';

const input: StoreMediaObjectInput = {
  userId: 'user', projectId: 'project', mediaId: 'media',
  storagePath: 'user/project/context/media.webp', mimeType: 'image/webp', sizeBytes: 4,
  file: new Blob(['test'], { type: 'image/webp' }),
};
const supabaseImage: MediaStorageTarget = {
  id: 'legacy', provider: 'SUPABASE', storagePath: 'legacy.webp', objectKey: null,
};
const r2Image: MediaStorageTarget = {
  id: 'external', provider: 'R2', storagePath: null,
  objectKey: 'u/user/p/project/media/original.webp',
};

class FakeStorageAdapter extends MediaProviderStorageAdapter {
  readonly batches: MediaStorageTarget[][] = [];
  readonly stored: StoreMediaObjectInput[] = [];
  failedIds = new Set<string>();

  constructor(override readonly provider: MediaStorageProvider, public enabled: boolean) { super(); }
  override async isAvailable(): Promise<boolean> { return this.enabled; }
  override async store(value: StoreMediaObjectInput): Promise<StoredObject | StorageUnavailable> {
    this.stored.push(value);
    return {
      storageProvider: this.provider, storageBucket: 'project-media',
      storagePath: this.provider === 'SUPABASE' ? value.storagePath : null,
      objectKey: this.provider === 'R2' ? 'u/user/p/project/media/original.webp' : null,
      sizeBytes: value.sizeBytes, mimeType: value.mimeType,
    };
  }
  override async resolveReadUrls(targets: readonly MediaStorageTarget[]): Promise<ReadonlyMap<string, string>> {
    this.batches.push([...targets]);
    return new Map(targets.map(target => [target.id, `${this.provider}:${target.id}`]));
  }
  override async download(target: MediaStorageTarget): Promise<Blob | null> { return new Blob([target.id]); }
  override async remove(target: MediaStorageTarget): Promise<boolean> { return !this.failedIds.has(target.id); }
}

function router(
  supabase = new FakeStorageAdapter('SUPABASE', true),
  r2 = new FakeStorageAdapter('R2', false),
): MediaStorageRouter {
  return new MediaStorageRouter(
    r2 as unknown as R2MediaStorageAdapter,
    supabase as unknown as SupabaseMediaStorageAdapter,
  );
}

describe('MediaStorageRouter', () => {
  it('fails closed instead of creating new Supabase Storage images', async () => {
    const supabase = new FakeStorageAdapter('SUPABASE', true);
    await expect(router(supabase).store(input)).rejects.toThrow('R2 para imágenes');
    expect(supabase.stored).toEqual([]);
  });

  it('prefers private R2 when explicitly enabled', async () => {
    const supabase = new FakeStorageAdapter('SUPABASE', true);
    const r2 = new FakeStorageAdapter('R2', true);
    expect((await router(supabase, r2).store(input)).storageProvider).toBe('R2');
    expect(r2.stored).toEqual([input]);
    expect(supabase.stored).toEqual([]);
  });

  it('reads legacy Supabase and new R2 images in the same list', async () => {
    const supabase = new FakeStorageAdapter('SUPABASE', true);
    const r2 = new FakeStorageAdapter('R2', true);
    const urls = await router(supabase, r2).resolveReadUrls([supabaseImage, r2Image]);
    expect([...urls]).toEqual([
      ['legacy', 'SUPABASE:legacy'],
      ['external', 'R2:external'],
    ]);
    expect(supabase.batches).toEqual([[supabaseImage]]);
    expect(r2.batches).toEqual([[r2Image]]);
  });

  it('routes R2 downloads and deletes through the R2 adapter', async () => {
    const r2 = new FakeStorageAdapter('R2', true);
    const storage = router(new FakeStorageAdapter('SUPABASE', true), r2);
    expect(await (await storage.download(r2Image)).text()).toBe('external');
    expect(await storage.remove(r2Image)).toBe(true);
    r2.failedIds.add('external');
    expect(await storage.removeMany([supabaseImage, r2Image])).toEqual([r2Image]);
  });
});
