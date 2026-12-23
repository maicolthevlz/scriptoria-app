import { Injectable,Injector } from '@angular/core';

import { supabase } from '../../core/services';
import { ImageCompressionService } from '../../domains/media/image-compression.service';
import { environment } from '../../../environments/environment';
import type {OfflineMediaUpload} from '../../domains/offline/offline.models';

const FUNCTION_NAME = 'profile-image-storage';

export interface Payload {
  error?: string;
  message?: string;
  intentId?: string;
  uploadUrl?: string;
  contentType?: string;
  readUrl?: string | null;
  deleted?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ProfileImageStorageAdapter {
  constructor(private readonly compression: ImageCompressionService,private readonly injector:Injector) {}

  isAvailable(): boolean {
    return environment.r2Images?.enabled === true;
  }

  async upload(file:File):Promise<string>{
    if(!this.isAvailable())throw new Error('R2 para imágenes aún no está configurado.');
    const {uploadProfileImage}=await import('./profile-image-upload');
    return uploadProfileImage(file,this.compression,this.injector,body=>this.call(body));
  }
  async resume(upload:OfflineMediaUpload):Promise<string>{
    const {resumeProfileImage}=await import('./profile-image-upload');
    return resumeProfileImage(upload,this.injector,body=>this.call(body));
  }

  async resolveReadUrl(): Promise<string | null> {
    if (!this.isAvailable()) return null;
    const payload = await this.call({ action: 'read-url' });
    return typeof payload.readUrl === 'string' && payload.readUrl.trim() ? payload.readUrl : null;
  }

  async remove(): Promise<boolean> {
    if (!this.isAvailable()) return false;
    const payload = await this.call({ action: 'delete' });
    return payload.deleted === true;
  }

  private async call(body: Record<string, unknown>): Promise<Payload> {
    const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body });
    if (error) throw error;
    const payload = (data ?? {}) as Payload;
    if (payload.error) throw this.failure(payload);
    return payload;
  }

  private failure(payload: Payload): Error {
    return new Error(payload.message ?? 'No fue posible completar la operación de avatar en R2.');
  }
}
