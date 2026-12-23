import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { PROJECT_MEDIA_BUCKET } from '../../domains/media/media.models';
import {
  MediaProviderStorageAdapter,
  MediaStorageProvider,
  MediaStorageTarget,
  StoredObject,
  StoreMediaObjectInput,
} from '../../domains/media/media-storage.port';

/** Private reader for legacy images and fallback while R2 is disabled. */
@Injectable({ providedIn: 'root' })
export class SupabaseMediaStorageAdapter extends MediaProviderStorageAdapter {
  override readonly provider: MediaStorageProvider = 'SUPABASE';

  override async isAvailable(): Promise<boolean> {
    return true;
  }

  override async store(input: StoreMediaObjectInput): Promise<StoredObject> {
    const { error } = await supabase.storage.from(PROJECT_MEDIA_BUCKET).upload(
      input.storagePath,
      input.file,
      {
        cacheControl: '3600',
        contentType: input.mimeType,
        upsert: false,
      },
    );
    if (error) throw error;
    return {
      storageProvider: 'SUPABASE',
      storageBucket: PROJECT_MEDIA_BUCKET,
      storagePath: input.storagePath,
      objectKey: null,
      sizeBytes: input.sizeBytes,
      mimeType: input.mimeType,
    };
  }

  override async resolveReadUrls(
    targets: readonly MediaStorageTarget[],
    expiresInSeconds: number,
  ): Promise<ReadonlyMap<string, string>> {
    const paths = targets.flatMap(target => target.storagePath ? [target.storagePath] : []);
    if (!paths.length) return new Map();

    const { data, error } = await supabase.storage
      .from(PROJECT_MEDIA_BUCKET)
      .createSignedUrls(paths, expiresInSeconds);
    if (error) throw error;

    const byPath = new Map(
      (data ?? []).flatMap(item => item.path && item.signedUrl
        ? [[item.path, item.signedUrl] as const]
        : []),
    );
    return new Map(targets.flatMap(target => {
      const url = target.storagePath ? byPath.get(target.storagePath) : null;
      return url ? [[target.id, url] as const] : [];
    }));
  }

  override async download(target: MediaStorageTarget): Promise<Blob | null> {
    if (!target.storagePath) return null;
    const { data, error } = await supabase.storage
      .from(PROJECT_MEDIA_BUCKET)
      .download(target.storagePath);
    if (error) throw error;
    return data;
  }

  override async remove(target: MediaStorageTarget): Promise<boolean> {
    if (!target.storagePath) return false;
    const { error } = await supabase.storage
      .from(PROJECT_MEDIA_BUCKET)
      .remove([target.storagePath]);
    return !error;
  }

  override async removeMany(
    targets: readonly MediaStorageTarget[],
  ): Promise<readonly MediaStorageTarget[]> {
    const failed: MediaStorageTarget[] = [];
    for (let from = 0; from < targets.length; from += 100) {
      const batch = targets.slice(from, from + 100);
      const paths = batch.flatMap(target => target.storagePath ? [target.storagePath] : []);
      if (paths.length !== batch.length) {
        failed.push(...batch.filter(target => !target.storagePath));
      }
      if (!paths.length) continue;
      const { error } = await supabase.storage.from(PROJECT_MEDIA_BUCKET).remove(paths);
      if (error) failed.push(...batch.filter(target => Boolean(target.storagePath)));
    }
    return failed;
  }
}
