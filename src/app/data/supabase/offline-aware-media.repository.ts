import { Injectable, Injector, inject } from '@angular/core';


import { MediaRepository } from '../repositories/media.repository';
import { SupabaseMediaRepository } from './supabase-media.repository';

import { ImageCompressionService } from '../../domains/media/image-compression.service';
import {
  MediaAsset,
  MediaAssetWithUrl,
  MediaDownload,
  MediaListQuery,
  ReorderMediaInput,
  UpdateMediaMetadataInput,
  UploadMediaInput,
  imageProfileForMediaCategory,
  validateImageFile,
} from '../../domains/media/media.models';
import { CharacterImageAllowance } from '../../domains/media/character-media-quota';
import { GlobalSettingsService } from '../../domains/settings/global-settings.service';

import { OfflineStoreService } from '../../domains/offline/offline-store.service';

import { SyncEngineService } from '../../domains/offline/sync-engine.service';
import { SessionService } from '../../core/services';
import {enterAdCriticalFlow} from '../../domains/monetization/ad-critical-flow';

/**
 * The media repository that gives image uploads the same local-first contract
 * already used by documents and entity sheets.
 *
 * Reads and remote mutations remain direct. Uploads are optimized once and
 * persisted with a stable id before permission checks and transmission. The
 * concrete Supabase repository is still the only component that knows how to
 * write metadata and private R2 bytes.
 */
@Injectable({ providedIn: 'root' })
export class OfflineAwareMediaRepository extends MediaRepository {
  private readonly injector=inject(Injector);
  private readonly remote = inject(SupabaseMediaRepository);
  private readonly imageCompression = inject(ImageCompressionService);
  private readonly globalSettings = inject(GlobalSettingsService);
  private readonly offline = inject(OfflineStoreService);
  private readonly sync = inject(SyncEngineService);
  private readonly session = inject(SessionService);

  override list(query: MediaListQuery): Promise<MediaAssetWithUrl[]> {
    return this.remote.list(query);
  }

  override characterImageAllowance(projectId: string): Promise<CharacterImageAllowance> {
    return this.remote.characterImageAllowance(projectId);
  }

  override async upload(input: UploadMediaInput): Promise<MediaAsset> {
    const leave=enterAdCriticalFlow();try{const {uploadLocalFirstMedia}=await import('./local-first-media-upload');return await uploadLocalFirstMedia(input,{injector:this.injector,session:this.session,offline:this.offline,sync:this.sync,remote:this.remote,imageCompression:this.imageCompression,globalSettings:this.globalSettings});}finally{leave();}
  }
  override updateMetadata(input: UpdateMediaMetadataInput): Promise<MediaAsset> {
    return this.remote.updateMetadata(input);
  }

  override reorder(input: ReorderMediaInput): Promise<void> {
    return this.remote.reorder(input);
  }

  override download(projectId: string, mediaId: string): Promise<MediaDownload> {
    return this.remote.download(projectId, mediaId);
  }

  override delete(projectId: string, mediaId: string): Promise<void> {
    return this.remote.delete(projectId, mediaId);
  }

  override setCover(projectId: string, entityId: string, mediaId: string | null): Promise<void> {
    return this.remote.setCover(projectId, entityId, mediaId);
  }

  override setProjectVisual(projectId: string, kind: 'cover' | 'representative', mediaId: string | null): Promise<void> {
    return this.remote.setProjectVisual(projectId, kind, mediaId);
  }


}
