import { Injectable,inject } from '@angular/core';

import { supabase,SessionService } from '../../core/services';
import { ProfileSettingsRecord, ProfileSettingsRepository } from '../repositories/profile-settings.repository';
import { ProfileImageStorageAdapter } from '../storage/profile-image-storage.adapter';

const PROJECT_MEDIA_BUCKET = 'project-media';

@Injectable({ providedIn: 'root' })
export class SupabaseProfileSettingsRepository implements ProfileSettingsRepository {
  private readonly session=inject(SessionService);
  constructor(private readonly profileImages: ProfileImageStorageAdapter) {}

  async getPreferences(userId: string): Promise<Record<string, unknown>> {
    const { data, error } = await supabase.from('profiles').select('preferences').eq('id', userId).maybeSingle();
    if (error) throw error;
    return asRecord(data?.['preferences']);
  }

  async updatePreferences(userId: string, preferences: Record<string, unknown>): Promise<void> {
    const { error } = await supabase.from('profiles').update({ preferences }).eq('id', userId);
    if (error) throw error;
  }

  async getProfile(userId: string): Promise<ProfileSettingsRecord | null> {
    const { data, error } = await supabase.from('profiles').select('preferences,display_name,avatar_url,avatar_object_key').eq('id', userId).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const r2Avatar = typeof data['avatar_object_key'] === 'string' && data['avatar_object_key'].trim()
      ? await this.profileImages.resolveReadUrl()
      : null;
    return {
      preferences: asRecord(data['preferences']),
      displayName: typeof data['display_name'] === 'string' ? data['display_name'] : '',
      avatarUrl: r2Avatar ?? (typeof data['avatar_url'] === 'string' && data['avatar_url'].trim() ? data['avatar_url'] : null),
    };
  }

  async updateDisplayName(userId: string, displayName: string): Promise<void> {
    const { error } = await supabase.from('profiles').update({ display_name: displayName }).eq('id', userId);
    if (error) throw error;
  }

  async uploadAvatar(userId: string, file: File): Promise<string | null> {
    // Cached identity selects the durable local partition only. The upload
    // endpoint and permission RPC still require a live authorized session.
    if(this.session.user()?.id!==userId)throw new Error('La cuenta activa no coincide con el perfil.');
    return this.profileImages.upload(file);
  }

  async removeAvatar(userId: string): Promise<void> {
    await this.assertCurrentUser(userId);
    const { data, error: readError } = await supabase.from('profiles').select('avatar_url').eq('id', userId).maybeSingle();
    if (readError) throw readError;
    if (this.profileImages.isAvailable()) {
      await this.profileImages.remove();
    } else {
      const { error: updateError } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', userId);
      if (updateError) throw updateError;
    }

    const oldPath = typeof data?.['avatar_url'] === 'string' ? extractStoragePath(data['avatar_url']) : null;
    if (oldPath) await supabase.storage.from(PROJECT_MEDIA_BUCKET).remove([oldPath]);
  }

  private async assertCurrentUser(expectedUserId: string): Promise<void> {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (data.user?.id !== expectedUserId) throw new Error('La cuenta activa no coincide con el perfil.');
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function extractStoragePath(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/storage\/v1\/object\/(?:sign|public)\/project-media\/(.+)/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}
