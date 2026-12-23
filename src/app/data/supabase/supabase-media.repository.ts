import { Injectable,Injector,inject } from '@angular/core';
import { logSupabaseError, supabase } from '../../core/services';
import { MediaRepository } from '../repositories/media.repository';
import { requireMutationRow } from '../../core/supabase-mutation';
import { resolveMediaStorageTarget, resolveStorageLocator } from '../../domains/media/media-provider';
import { MediaStoragePort } from '../../domains/media/media-storage.port';
import { ImageCompressionService } from '../../domains/media/image-compression.service';
import {
  MediaAsset,
  MediaAssetWithUrl,
  MediaCategory,
  MediaDownload,
  MediaListQuery,
  MAX_MEDIA_FILE_BYTES,
  MediaValidationError,
  MediaVariantMap,
  PROJECT_MEDIA_BUCKET,
  ReorderMediaInput,
  SupportedImageMimeType,
  UpdateMediaMetadataInput,
  UploadMediaInput,
  assertMediaUuid,
  buildMediaDownloadName,
  buildMediaStoragePath,
  imageProfileForMediaCategory,
  isMediaCategory,
  isSupportedImageMimeType,
  mediaTagsFromMetadata,
  normalizeMediaTags,
  validateImageFile,
} from '../../domains/media/media.models';
import { CharacterImageAllowance } from '../../domains/media/character-media-quota';
import { ProjectReadInvalidationService } from '../project-read-invalidation.service';
import { GlobalSettingsService } from '../../domains/settings/global-settings.service';
import { imageCompressionForQuality } from '../../domains/settings/global-settings.models';

interface MediaRow {
  id: string;
  project_id: string;
  entity_id: string | null;
  document_id: string | null;
  storage_bucket: string;
  storage_path: string | null;
  storage_provider: string | null;
  object_key: string | null;
  variants: Record<string, unknown> | null;
  checksum: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  title: string | null;
  description: string | null;
  category: string;
  alt_text: string | null;
  artist_name: string | null;
  source_url: string | null;
  copyright_note: string | null;
  story_date: string | null;
  sort_order: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface MediaOrderRow {
  id: string;
  sort_order: number;
}

@Injectable({ providedIn: 'root' })
export class SupabaseMediaRepository extends MediaRepository {
  private readonly injector=inject(Injector);
  constructor(
    private readonly imageCompression: ImageCompressionService,
    private readonly invalidation: ProjectReadInvalidationService,
    private readonly externalStorage: MediaStoragePort,
    private readonly globalSettings: GlobalSettingsService,
  ) {
    super();
  }

  override async list(query: MediaListQuery): Promise<MediaAssetWithUrl[]> {
    assertMediaUuid(query.projectId, 'El proyecto');
    if (query.entityId) assertMediaUuid(query.entityId, 'La entidad');
    if (query.entityIds) query.entityIds.forEach((entityId) => assertMediaUuid(entityId, 'La entidad'));
    if (query.documentId) assertMediaUuid(query.documentId, 'El documento');
    if (query.entityId && query.entityIds?.length) throw new Error('La galería no puede filtrar una entidad y una lista de entidades a la vez.');
    if (query.projectLevelOnly && (query.entityId || query.entityIds?.length || query.documentId)) throw new Error('La galería de proyecto no puede filtrar además por entidad o documento.');
    if (query.entityIds && query.entityIds.length === 0) return [];

    const rows: MediaRow[] = [];
    let cursor: string | undefined;
    for (;;) {
      let request = supabase.from('media_assets').select('*').eq('project_id', query.projectId);
      if (query.entityId) request = request.eq('entity_id', query.entityId);
      if (query.entityIds?.length) request = request.in('entity_id', query.entityIds);
      if (query.documentId) request = request.eq('document_id', query.documentId);
      if (query.projectLevelOnly) request = request.is('entity_id', null).is('document_id', null);
      if (query.category) request = request.eq('category', query.category);
      if (cursor) request = request.gt('id', cursor);
      const { data, error } = await request.order('id').limit(100);
      if (error) throw error;

      const page = (data ?? []) as MediaRow[];
      if (!page.length) break;
      const next = page[page.length - 1].id;
      if (cursor && next <= cursor) throw new Error('No se pudo avanzar en la galería.');
      rows.push(...page);
      cursor = next;
    }
    // UUID keyset avoids OFFSET and lower server caps; retain the visual order.
    rows.sort((a, b) => a.sort_order - b.sort_order
      || Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
    const assets = rows.map(mapMediaRow);
    if (assets.length === 0) return [];

    const expiresIn = signedUrlLifetime(query.signedUrlExpiresInSeconds);
    const expiresAt = new Date(Date.now() + expiresIn * 1000);
    const urls = new Map<string, string>();
    for (let offset = 0; offset < assets.length; offset += 100) {
      const pageUrls = await this.externalStorage.resolveReadUrls(
        assets.slice(offset, offset + 100).map(asset => resolveMediaStorageTarget(asset.id, {
          storage_provider: asset.storageProvider,
          storage_path: asset.storagePath,
          object_key: asset.objectKey,
        })),
        expiresIn,
      );
      for (const [id, url] of pageUrls) urls.set(id, url);
    }

    return assets.map(asset => {
      const signedUrl = urls.get(asset.id);
      if (!signedUrl) {
        throw new Error(`No fue posible autorizar la imagen privada ${asset.id}.`);
      }
      return {
        ...asset,
        signedUrl,
        signedUrlExpiresAt: expiresAt,
      };
    });
  }

  override async characterImageAllowance(projectId: string): Promise<CharacterImageAllowance> {
    assertMediaUuid(projectId, 'El proyecto');
    const { data, error } = await supabase.rpc('character_media_quota', { target_project_id: projectId });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('No fue posible calcular la disponibilidad de imágenes.');
    return {
      usedCount: Number(row['used_count'] ?? 0),
      freeLimit: Number(row['free_limit'] ?? 6),
      rewardedSlotsRemaining: Number(row['rewarded_slots_remaining'] ?? 0),
      unlimited: Boolean(row['unlimited']),
    };
  }

  override async upload(input: UploadMediaInput): Promise<MediaAsset> {
    assertMediaUuid(input.projectId, 'El proyecto');
    if (input.entityId && input.documentId) throw new Error('La imagen no puede pertenecer a una entidad y a un documento al mismo tiempo.');
    const contextId = input.entityId ?? input.documentId ?? input.contextId;
    if (!contextId) throw new Error('La imagen necesita un contexto privado.');
    assertMediaUuid(contextId, 'El contexto');
    if (input.entityId) assertMediaUuid(input.entityId, 'La entidad');
    if (input.documentId) assertMediaUuid(input.documentId, 'El documento');
    if (input.category && !isMediaCategory(input.category)) throw new Error('La categoría multimedia no es válida.');

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!userData.user) throw new Error('Debes iniciar sesión para subir imágenes.');

    const mediaId = input.mediaId ?? crypto.randomUUID();
    assertMediaUuid(mediaId, 'El archivo');
    const permission=await this.injector.get((await import('./contextual-rewards.repository')).ContextualRewardsRepository).image(input.projectId,mediaId,input.entityId??null,input.documentId??null,input.category??'OTHER');
    if(permission.state==='PENDING_UNLOCK')throw new Error('image_ad_required: la imagen sigue guardada localmente, pendiente de desbloqueo.');
    const imageProfile = input.imageProfile ?? imageProfileForMediaCategory(input.category);
    const preferred = imageCompressionForQuality(this.globalSettings.settings().imageQuality);
    const compressed = input.prepared
      ? {
          file: input.file,
          mimeType: await validateImageFile(input.file),
          width: input.prepared.width,
          height: input.prepared.height,
          originalWidth: input.prepared.originalWidth,
          originalHeight: input.prepared.originalHeight,
          compressed: input.prepared.compressed,
        }
      : await this.imageCompression.compress(input.file, {
          maxWidth: Math.min(preferred.maxWidth, input.compression?.maxWidth ?? Number.POSITIVE_INFINITY),
          maxHeight: Math.min(preferred.maxHeight, input.compression?.maxHeight ?? Number.POSITIVE_INFINITY),
          quality: Math.min(preferred.quality, input.compression?.quality ?? 1),
        }, imageProfile);
    if (input.prepared && (input.file.size > MAX_MEDIA_FILE_BYTES
      || ![compressed.width, compressed.height, compressed.originalWidth, compressed.originalHeight]
        .every(value => Number.isFinite(value) && value > 0))) {
      throw new MediaValidationError('La imagen optimizada pendiente no es válida.');
    }
    const checksum = await sha256Hex(compressed.file);
    const { data: duplicate, error: duplicateError } = await supabase
      .from('media_assets')
      .select('*')
      .eq('project_id', input.projectId)
      .eq('checksum', checksum)
      .limit(1)
      .maybeSingle();
    if (duplicateError) throw duplicateError;
    if (duplicate) {
      if (duplicate.id === mediaId) return mapMediaRow(duplicate as MediaRow);
      throw new Error('Esta imagen ya existe en el proyecto.');
    }
    const storagePath = buildMediaStoragePath(userData.user.id, input.projectId, contextId, mediaId, compressed.mimeType);
    const sortOrder = await this.nextSortOrder(input.projectId, input.entityId, input.documentId);
    const tags = normalizeMediaTags(input.tags ?? mediaTagsFromMetadata(input.metadata ?? {}));
    const metadata: Record<string, unknown> = {
      ...(input.metadata ?? {}),
      tags,
      originalFileName: input.prepared?.originalFileName ?? input.file.name,
      originalMimeType: input.prepared?.originalMimeType ?? input.file.type,
      originalSizeBytes: input.prepared?.originalSizeBytes ?? input.file.size,
      finalSizeBytes: compressed.file.size,
      compressionRatio: Number((compressed.file.size / (input.prepared?.originalSizeBytes ?? input.file.size)).toFixed(4)),
      checksum,
      imageProfile,
      compressed: compressed.compressed,
      originalWidth: compressed.originalWidth,
      originalHeight: compressed.originalHeight,
    };

    const stored = await this.externalStorage.store({
      userId: userData.user.id,
      projectId: input.projectId,
      mediaId,
      storagePath,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.file.size,
      file: compressed.file,
      entityId: input.entityId ?? null,
      documentId: input.documentId ?? null,
      variant: 'original',
    });
    if (stored.checksum && stored.checksum !== checksum) {
      await this.externalStorage.remove({
        id: mediaId,
        provider: stored.storageProvider,
        storagePath: stored.storagePath,
        objectKey: stored.objectKey,
      });
      throw new Error('La verificación de integridad de la imagen no coincide.');
    }

    const { data, error: insertError } = await supabase.from('media_assets').insert({
      id: mediaId,
      project_id: input.projectId,
      entity_id: input.entityId ?? null,
      document_id: input.documentId ?? null,
      storage_bucket: stored.storageBucket,
      storage_path: stored.storagePath,
      storage_provider: stored.storageProvider,
      object_key: stored.objectKey,
      mime_type: stored.mimeType,
      size_bytes: stored.sizeBytes,
      checksum: stored.checksum ?? checksum,
      width: compressed.width,
      height: compressed.height,
      title: optionalText(input.title),
      description: optionalText(input.description),
      category: input.category ?? 'OTHER',
      alt_text: optionalText(input.altText),
      artist_name: optionalText(input.artistName),
      source_url: optionalText(input.sourceUrl),
      copyright_note: optionalText(input.copyrightNote),
      story_date: optionalText(input.storyDate),
      sort_order: sortOrder,
      metadata,
    }).select().single();

    if (insertError) {
      logSupabaseError('supabase-media.upload.insert', insertError);
      const rollbackSucceeded = await this.externalStorage.remove({
        id: mediaId,
        provider: stored.storageProvider,
        storagePath: stored.storagePath,
        objectKey: stored.objectKey,
      });
      if (!rollbackSucceeded) {
        throw new Error(`No se guardaron los metadatos y tampoco fue posible retirar el archivo ${storagePath}.`, { cause: insertError });
      }
      throw insertError;
    }
    const asset = mapMediaRow(data as MediaRow);
    this.invalidation.projectChanged(input.projectId);
    return asset;
  }

  override async updateMetadata(input: UpdateMediaMetadataInput): Promise<MediaAsset> {
    assertMediaUuid(input.projectId, 'El proyecto');
    assertMediaUuid(input.mediaId, 'El archivo');
    if (input.category !== undefined && !isMediaCategory(input.category)) throw new Error('La categoría multimedia no es válida.');

    const changes: Record<string, unknown> = {};
    if (input.title !== undefined) changes['title'] = optionalText(input.title);
    if (input.description !== undefined) changes['description'] = optionalText(input.description);
    if (input.category !== undefined) changes['category'] = input.category;
    if (input.altText !== undefined) changes['alt_text'] = optionalText(input.altText);
    if (input.artistName !== undefined) changes['artist_name'] = optionalText(input.artistName);
    if (input.sourceUrl !== undefined) changes['source_url'] = optionalText(input.sourceUrl);
    if (input.copyrightNote !== undefined) changes['copyright_note'] = optionalText(input.copyrightNote);
    if (input.storyDate !== undefined) changes['story_date'] = optionalText(input.storyDate);
    if (input.tags !== undefined) {
      const current = await this.getRow(input.projectId, input.mediaId);
      changes['metadata'] = { ...(current.metadata ?? {}), tags: normalizeMediaTags(input.tags) };
    }
    if (Object.keys(changes).length === 0) return mapMediaRow(await this.getRow(input.projectId, input.mediaId));

    const { data, error } = await supabase.from('media_assets').update(changes)
      .eq('project_id', input.projectId).eq('id', input.mediaId).select().single();
    if (error) {
      logSupabaseError('supabase-media.updateMetadata', error);
      throw error;
    }
    const asset = mapMediaRow(data as MediaRow);
    this.invalidation.projectChanged(input.projectId);
    return asset;
  }

  override async reorder(input: ReorderMediaInput): Promise<void> {
    assertMediaUuid(input.projectId, 'El proyecto');
    if (input.entityId && input.documentId) throw new Error('El orden no puede mezclar una entidad con un documento.');
    if (input.entityId) assertMediaUuid(input.entityId, 'La entidad');
    if (input.documentId) assertMediaUuid(input.documentId, 'El documento');
    input.orderedMediaIds.forEach(id => assertMediaUuid(id, 'El archivo'));
    if (new Set(input.orderedMediaIds).size !== input.orderedMediaIds.length) throw new Error('El orden contiene archivos repetidos.');

    const atomic = await supabase.rpc('reorder_media_gallery', {
      target_project_id: input.projectId,
      ordered_media_ids: input.orderedMediaIds,
      target_entity_id: input.entityId ?? null,
      target_document_id: input.documentId ?? null,
    });
    if (!atomic.error) {
      if (atomic.data !== input.orderedMediaIds.length) throw new Error('No se pudo confirmar el orden completo de la galería.');
      this.invalidation.projectChanged(input.projectId);
      return;
    }
    // Rolling deployment only: never fall back after authorization, network or
    // transaction failures. Older servers alone retain the bounded legacy path.
    if (atomic.error.code !== 'PGRST202') throw atomic.error;

    const current: MediaOrderRow[] = [];
    let cursor: string | undefined;
    for (;;) {
      let listRequest = supabase.from('media_assets').select('id,sort_order').eq('project_id', input.projectId);
      if (input.entityId) listRequest = listRequest.eq('entity_id', input.entityId);
      else if (input.documentId) listRequest = listRequest.eq('document_id', input.documentId);
      else listRequest = listRequest.is('entity_id', null).is('document_id', null);
      if (cursor) listRequest = listRequest.gt('id', cursor);
      const { data, error } = await listRequest.order('id').limit(100);
      if (error) {
        logSupabaseError('supabase-media.reorder.list', error);
        throw error;
      }
      const page = (data ?? []) as MediaOrderRow[];
      if (!page.length) break;
      const next = page[page.length - 1].id;
      if (cursor && next <= cursor) throw new Error('No se pudo leer el orden completo de la galería.');
      current.push(...page);
      cursor = next;
    }
    const expected = new Set(current.map(row => row.id));
    if (current.length !== input.orderedMediaIds.length || input.orderedMediaIds.some(id => !expected.has(id))) {
      throw new Error('El orden debe incluir exactamente todos los archivos de la galería.');
    }
    if (current.length === 0) return;

    const results = await settledMediaBatches(input.orderedMediaIds, (id, index) => {
      let request = supabase.from('media_assets').update({ sort_order: index }).eq('project_id', input.projectId).eq('id', id);
      if (input.entityId) request = request.eq('entity_id', input.entityId);
      else if (input.documentId) request = request.eq('document_id', input.documentId);
      else request = request.is('entity_id', null).is('document_id', null);
      return request.select('id').maybeSingle();
    });
    const failure = results.find(result => result.status === 'rejected' || result.value.error || result.value.data === null);
    if (!failure) {
      this.invalidation.projectChanged(input.projectId);
      return;
    }

    await settledMediaBatches(current, row => {
      let request = supabase.from('media_assets').update({ sort_order: row.sort_order })
        .eq('project_id', input.projectId).eq('id', row.id);
      if (input.entityId) request = request.eq('entity_id', input.entityId);
      else if (input.documentId) request = request.eq('document_id', input.documentId);
      else request = request.is('entity_id', null).is('document_id', null);
      return request;
    });
    if (failure.status === 'rejected') throw failure.reason;
    requireMutationRow(failure.value, 'No se pudo confirmar el nuevo orden de la galería.');
  }

  override async download(projectId: string, mediaId: string): Promise<MediaDownload> {
    assertMediaUuid(projectId, 'El proyecto');
    assertMediaUuid(mediaId, 'El archivo');
    const asset = mapMediaRow(await this.getRow(projectId, mediaId));
    const fileName = buildMediaDownloadName(asset.title, asset.id, asset.mimeType);

    const target = resolveMediaStorageTarget(asset.id, {
      storage_provider: asset.storageProvider,
      storage_path: asset.storagePath,
      object_key: asset.objectKey,
    });
    return { blob: await this.externalStorage.download(target), fileName };
  }

  override async delete(projectId: string, mediaId: string): Promise<void> {
    assertMediaUuid(projectId, 'El proyecto');
    assertMediaUuid(mediaId, 'El archivo');
    const asset = mapMediaRow(await this.getRow(projectId, mediaId));

    // Bytes first: while the metadata exists, every provider remains
    // authorizable and a failed removal can be retried without creating an
    // untraceable orphan.
    const removed = await this.externalStorage.remove(resolveMediaStorageTarget(asset.id, {
      storage_provider: asset.storageProvider,
      storage_path: asset.storagePath,
      object_key: asset.objectKey,
    }));
    if (!removed) throw new Error('No fue posible eliminar el archivo del almacenamiento.');
    const deleteResult = await supabase.from('media_assets').delete()
      .eq('project_id', projectId).eq('id', mediaId).select('id').maybeSingle();
    if (deleteResult.error) {
      logSupabaseError('supabase-media.delete', deleteResult.error);
    }
    requireMutationRow(deleteResult, 'No se pudo confirmar la eliminación del archivo.');
    this.invalidation.projectChanged(projectId);
  }

  override async setCover(projectId: string, entityId: string, mediaId: string | null): Promise<void> {
    assertMediaUuid(projectId, 'El proyecto');
    assertMediaUuid(entityId, 'La entidad');
    if (mediaId) {
      assertMediaUuid(mediaId, 'El archivo');
      const media = await this.getRow(projectId, mediaId);
      if (media.entity_id !== entityId) throw new Error('La portada debe pertenecer a la galería de esta entidad.');
    }
    const result = await supabase.from('entities').update({ cover_media_id: mediaId })
      .eq('project_id', projectId).eq('id', entityId).select('id').maybeSingle();
    requireMutationRow(result, 'La portada de la entidad no se actualizó.');
    this.invalidation.projectChanged(projectId);
  }

  override async setProjectVisual(projectId: string, kind: 'cover' | 'representative', mediaId: string | null): Promise<void> {
    assertMediaUuid(projectId, 'El proyecto');
    if (mediaId) {
      assertMediaUuid(mediaId, 'El archivo');
      const media = await this.getRow(projectId, mediaId);
      if (media.entity_id || media.document_id) throw new Error('La imagen debe pertenecer directamente al proyecto.');
      const expectedCategory: MediaCategory = kind === 'cover' ? 'PROJECT_COVER' : 'PROJECT_IMAGE';
      if (media.category !== expectedCategory) throw new Error('La imagen no tiene la categoría visual esperada.');
    }
    const column = kind === 'cover' ? 'cover_media_id' : 'representative_media_id';
    const result = await supabase.from('projects').update({ [column]: mediaId }).eq('id', projectId)
      .select('id').maybeSingle();
    requireMutationRow(result, 'La imagen del proyecto no se actualizó.');
    this.invalidation.projectLibraryChanged(projectId);
  }

  private async getRow(projectId: string, mediaId: string): Promise<MediaRow> {
    const { data, error } = await supabase.from('media_assets').select('*')
      .eq('project_id', projectId).eq('id', mediaId).single();
    if (error) throw error;
    return data as MediaRow;
  }

  private async nextSortOrder(projectId: string, entityId?: string, documentId?: string): Promise<number> {
    let request = supabase.from('media_assets').select('sort_order').eq('project_id', projectId);
    if (entityId) request = request.eq('entity_id', entityId);
    else if (documentId) request = request.eq('document_id', documentId);
    else request = request.is('entity_id', null).is('document_id', null);
    const { data, error } = await request.order('sort_order', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data ? Number(data['sort_order']) + 1 : 0;
  }
}

async function sha256Hex(value: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await value.arrayBuffer());
  return [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

function mapMediaRow(row: MediaRow): MediaAsset {
  const locator = resolveStorageLocator(row);
  // The physical R2 bucket is a server secret. Both providers use the same
  // logical media label in PostgreSQL.
  if (row.storage_bucket !== PROJECT_MEDIA_BUCKET) {
    throw new Error('El archivo no pertenece al bucket privado de Scriptoria.');
  }
  if (!isSupportedImageMimeType(row.mime_type)) throw new Error(`Tipo multimedia no compatible: ${row.mime_type}`);
  if (!isMediaCategory(row.category)) throw new Error(`Categoría multimedia no compatible: ${row.category}`);
  const metadata = row.metadata ?? {};
  return {
    id: row.id,
    projectId: row.project_id,
    entityId: row.entity_id,
    documentId: row.document_id,
    storageBucket: PROJECT_MEDIA_BUCKET,
    storageProvider: locator.provider,
    storagePath: locator.storagePath,
    objectKey: locator.objectKey,
    variants: (row.variants ?? {}) as MediaVariantMap,
    checksum: row.checksum ?? null,
    mimeType: row.mime_type as SupportedImageMimeType,
    sizeBytes: Number(row.size_bytes),
    width: row.width,
    height: row.height,
    title: row.title,
    description: row.description,
    category: row.category as MediaCategory,
    altText: row.alt_text,
    artistName: row.artist_name,
    sourceUrl: row.source_url,
    copyrightNote: row.copyright_note,
    storyDate: row.story_date,
    sortOrder: row.sort_order,
    tags: mediaTagsFromMetadata(metadata),
    metadata,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/** Bound both writes and compensation; wait for every write before rollback. */
async function settledMediaBatches<T, R>(items: readonly T[], action: (item: T, index: number) => PromiseLike<R>) {
  const results: PromiseSettledResult<R>[] = [];
  for (let offset = 0; offset < items.length; offset += 8) {
    results.push(...await Promise.allSettled(items.slice(offset, offset + 8)
      .map((item, index) => action(item, offset + index))));
  }
  return results;
}

function optionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function signedUrlLifetime(value: number | undefined): number {
  if (!Number.isFinite(value)) return 3600;
  return Math.min(86400, Math.max(60, Math.floor(value as number)));
}
