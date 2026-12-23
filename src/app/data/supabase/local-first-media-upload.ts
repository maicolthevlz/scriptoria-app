import type {Injector} from '@angular/core';
import {Capacitor} from '@capacitor/core';
import {knownOffline,canRetryLater} from './offline-save-policy';
import {OfflineMediaUploadQueued} from '../../domains/offline/offline.models';
import {imageProfileForMediaCategory,validateImageFile,type UploadMediaInput,type MediaAsset} from '../../domains/media/media.models';
import {imageCompressionForQuality} from '../../domains/settings/global-settings.models';
import type {SessionService} from '../../core/services';
import type {OfflineStoreService} from '../../domains/offline/offline-store.service';
import type {SyncEngineService} from '../../domains/offline/sync-engine.service';
import type {SupabaseMediaRepository} from './supabase-media.repository';
import type {ImageCompressionService} from '../../domains/media/image-compression.service';
import type {GlobalSettingsService} from '../../domains/settings/global-settings.service';
interface UploadDependencies{injector:Injector;session:SessionService;offline:OfflineStoreService;sync:SyncEngineService;remote:SupabaseMediaRepository;imageCompression:ImageCompressionService;globalSettings:GlobalSettingsService;}
export async function uploadLocalFirstMedia(input:UploadMediaInput,deps:UploadDependencies):Promise<MediaAsset>{
    const owner = deps.session.user()?.id;
    if (!owner) throw new Error('Inicia sesión para guardar imágenes.');
    const prepared = await prepareMedia(input,deps);
    if (deps.session.user()?.id !== owner) throw new Error('La cuenta cambió antes de guardar la imagen.');
    // Commit the bytes before HTTP. A process kill during upload can now retry
    // using the same id and the original durable blob.
    const queued = await deps.offline.captureMediaUpload(prepared);
    if (deps.session.user()?.id !== owner) throw new Error('La cuenta cambió. La imagen se conserva en su cuenta original.');
    await deps.offline.markMediaUnlockState(queued.id,'pending_unlock');
    if(!knownOffline()){
      let unlocked=false;
      try{unlocked=await deps.injector.get((await import('../../domains/monetization/image-upload-gate.service')).ImageUploadGateService).unlock({...prepared,mediaId:queued.id});}catch{/* Durable bytes remain pending. */}
      if(!unlocked)throw new OfflineMediaUploadQueued(queued.id,'Imagen guardada localmente: carga pendiente de desbloqueo. Puedes continuar desde Trabajo offline.');
      await deps.offline.markMediaUnlockState(queued.id,'unlocked');
    }

    if (!knownOffline() && Capacitor.getPlatform() !== 'android') {
      try {
        const asset = await deps.remote.upload(prepared);
        await deps.offline.removeMediaUpload(queued.id);
        return asset;
      } catch (error) {
        if (!canRetryLater(error)) throw error;
      }
    }

    deps.sync.kick();
    void deps.sync.watch(input.projectId).catch(() => {});
    throw new OfflineMediaUploadQueued(queued.id);
  }

async function prepareMedia(input: UploadMediaInput,deps:UploadDependencies): Promise<UploadMediaInput> {
    const originalMimeType = await validateImageFile(input.file);
    const imageProfile = input.imageProfile ?? imageProfileForMediaCategory(input.category);
    const preferred = imageCompressionForQuality(deps.globalSettings.settings().imageQuality);
    const compressed = await deps.imageCompression.compress(input.file, {
      maxWidth: Math.min(preferred.maxWidth, input.compression?.maxWidth ?? Number.POSITIVE_INFINITY),
      maxHeight: Math.min(preferred.maxHeight, input.compression?.maxHeight ?? Number.POSITIVE_INFINITY),
      quality: Math.min(preferred.quality, input.compression?.quality ?? 1),
    }, imageProfile);

    return {
      ...input,
      mediaId: input.mediaId ?? crypto.randomUUID(),
      file: compressed.file,
      imageProfile,
      prepared: {
        originalFileName: input.file.name,
        originalMimeType,
        originalSizeBytes: input.file.size,
        width: compressed.width,
        height: compressed.height,
        originalWidth: compressed.originalWidth,
        originalHeight: compressed.originalHeight,
        compressed: compressed.compressed,
      },
    };
  }
