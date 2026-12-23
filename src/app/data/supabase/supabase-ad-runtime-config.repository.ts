import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { AdRuntimeConfigRepository } from '../repositories/ad-runtime-config.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseAdRuntimeConfigRepository extends AdRuntimeConfigRepository {
  override async load(): Promise<Record<string, unknown> | null> {
    const { data, error } = await supabase.from('ad_runtime_config').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    return data as Record<string, unknown> | null;
  }
}
