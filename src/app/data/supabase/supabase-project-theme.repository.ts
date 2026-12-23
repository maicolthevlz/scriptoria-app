import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { ProjectThemeRepository } from '../repositories/project-theme.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseProjectThemeRepository extends ProjectThemeRepository {
  override async getRewardTheme(projectId: string): Promise<string | null> {
    const result = await supabase.from('projects').select('cover_config').eq('id', projectId).maybeSingle();
    if (result.error) throw result.error;
    const config = result.data?.['cover_config'];
    return config && typeof config === 'object' && typeof (config as Record<string, unknown>)['rewardTheme'] === 'string'
      ? (config as Record<string, string>)['rewardTheme']
      : null;
  }

  override async setRewardTheme(projectId: string, themeToken: string | null): Promise<void> {
    const result = await supabase.from('projects').select('cover_config').eq('id', projectId).maybeSingle();
    if (result.error) throw result.error;
    const coverConfig = { ...((result.data?.['cover_config'] as Record<string, unknown> | null) ?? {}), rewardTheme: themeToken };
    const update = await supabase.from('projects').update({ cover_config: coverConfig }).eq('id', projectId);
    if (update.error) throw update.error;
  }
}
