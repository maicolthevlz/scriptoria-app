import { Injectable } from '@angular/core';

import {
  MediaStoragePort,
  MediaStorageTarget,
  StoredObject,
  StoreMediaObjectInput,
} from '../../domains/media/media-storage.port';
import { SupabaseMediaStorageAdapter } from './supabase-media-storage.adapter';
import { R2MediaStorageAdapter } from './r2-media-storage.adapter';

/**
 * Every new image write goes to private R2. Supabase Storage remains a
 * read/delete adapter only for historical rows; silently writing there when
 * R2 is unavailable would create a second active image architecture.
 */
@Injectable({ providedIn: 'root' })
export class MediaStorageRouter extends MediaStoragePort {
  constructor(
    private readonly r2: R2MediaStorageAdapter,
    private readonly supabaseStorage: SupabaseMediaStorageAdapter,
  ) {
    super();
  }

  override async store(input: StoreMediaObjectInput): Promise<StoredObject> {
    if (!await this.r2.isAvailable()) {
      throw new Error('R2 para imágenes no está habilitado en este entorno.');
    }
    const stored = await this.r2.store(input);
    if (typeof stored !== 'string') return stored;
    throw new Error('R2 para imágenes no está disponible en este momento.');
  }

  override async resolveReadUrls(
    targets: readonly MediaStorageTarget[],
    expiresInSeconds = 3600,
  ): Promise<ReadonlyMap<string, string>> {
    const lifetime = Math.min(86400, Math.max(60, Math.floor(expiresInSeconds)));
    const supabaseTargets = targets.filter(target => target.provider === 'SUPABASE');
    const r2Targets = targets.filter(target => target.provider === 'R2');
    const [supabaseUrls, r2Urls] = await Promise.all([
      this.supabaseStorage.resolveReadUrls(supabaseTargets, lifetime),
      this.r2.resolveReadUrls(r2Targets, lifetime),
    ]);
    return new Map([...supabaseUrls, ...r2Urls]);
  }

  override async download(target: MediaStorageTarget): Promise<Blob> {
    const adapter = target.provider === 'SUPABASE' ? this.supabaseStorage : this.r2;
    const blob = await adapter.download(target);
    if (!blob) throw new Error('No fue posible descargar el archivo.');
    return blob;
  }

  override async remove(target: MediaStorageTarget): Promise<boolean> {
    if (target.provider === 'SUPABASE') return this.supabaseStorage.remove(target);
    return this.r2.remove(target);
  }

  override async removeMany(
    targets: readonly MediaStorageTarget[],
  ): Promise<readonly MediaStorageTarget[]> {
    const supabaseTargets = targets.filter(target => target.provider === 'SUPABASE');
    const r2Targets = targets.filter(target => target.provider === 'R2');
    const [supabaseFailed, r2Failed] = await Promise.all([
      this.supabaseStorage.removeMany(supabaseTargets),
      this.r2.removeMany(r2Targets),
    ]);
    return [...supabaseFailed, ...r2Failed];
  }
}
