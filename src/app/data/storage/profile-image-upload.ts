import type {Injector} from '@angular/core';
import {SessionService} from '../../core/services';
import {OfflineStoreService} from '../../domains/offline/offline-store.service';
import {OfflineMediaUploadQueued,type OfflineMediaUpload} from '../../domains/offline/offline.models';
import {ContextualRewardsRepository} from '../supabase/contextual-rewards.repository';
import {validateImageFile} from '../../domains/media/media.models';
import type {ImageCompressionService} from '../../domains/media/image-compression.service';
import type {Payload} from './profile-image-storage.adapter';
type Call=(body:Record<string,unknown>)=>Promise<Payload>;
const failure=(payload:Payload)=>new Error(payload.message??'No fue posible confirmar la foto de perfil.');
export async function uploadProfileImage(file:File,compression:ImageCompressionService,injector:Injector,call:Call):Promise<string>{
    const session=injector.get(SessionService),actor=session.user()?.id;
    if(!actor)throw Error('Inicia sesión para proteger esta imagen.');
    const optimized = await compression.compress(file, undefined, 'avatar');
    const originalMimeType=await validateImageFile(file);
    if(actor!==session.user()?.id)throw Error('La cuenta cambió antes de guardar la imagen.');
    const store=injector.get(OfflineStoreService);const mediaId=crypto.randomUUID();
    const queued=await store.captureMediaUpload({projectId:actor,contextId:actor,mediaId,file:optimized.file,profileAvatar:true,category:'OTHER',unlockState:'pending_unlock',prepared:{originalFileName:file.name,originalMimeType,originalSizeBytes:file.size,width:optimized.width,height:optimized.height,originalWidth:optimized.originalWidth,originalHeight:optimized.originalHeight,compressed:optimized.compressed}});
    if(actor!==session.user()?.id)throw new OfflineMediaUploadQueued(mediaId,'La foto se conserva en su cuenta original.');
    let unlocked=false;try{unlocked=await injector.get((await import('../../domains/monetization/image-upload-gate.service')).ImageUploadGateService).unlock({...queued.input,projectId:actor,mediaId});}catch{}
    if(!unlocked)throw new OfflineMediaUploadQueued(mediaId,'Foto guardada localmente, pendiente de desbloqueo. Puedes continuar desde Trabajo offline de tu perfil.');
    await store.markMediaUnlockState(mediaId,'unlocked');
    try{const url=await resumeProfileImage(queued,injector,call);await store.removeMediaUpload(mediaId);return url;}
    catch{throw new OfflineMediaUploadQueued(mediaId,'Foto protegida en este dispositivo; la subida se reintentará al recuperar conexión.');}
  }
export async function resumeProfileImage(upload:OfflineMediaUpload,injector:Injector,call:Call):Promise<string>{
    const permission=await injector.get(ContextualRewardsRepository).profileImage(upload.id);
    if(permission.state==='PENDING_UNLOCK')throw Error('profile_image_ad_required');
    const requested = await call({
      action: 'request-upload',
      mediaId:upload.id,
      mimeType: upload.fileType,
      sizeBytes: upload.file.size,
    });
    if(requested.readUrl)return requested.readUrl;
    if (!requested.intentId || !requested.uploadUrl || !requested.contentType) {
      throw failure(requested);
    }
    const response = await fetch(requested.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': requested.contentType },
      body: upload.file,
    });
    if (!response.ok) throw new Error('No fue posible subir el avatar optimizado a R2.');

    const completed = await call({ action: 'complete-upload', intentId: requested.intentId });
    if (!completed.readUrl) throw failure(completed);
    return completed.readUrl;
  }

