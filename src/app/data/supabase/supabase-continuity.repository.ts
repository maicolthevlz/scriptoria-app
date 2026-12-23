import { Injectable } from '@angular/core';

import { supabase } from '../../core/services';
import { normalizeContinuitySnapshot } from '../../domains/continuity/continuity.snapshot';
import type { ContinuityContext } from '../../domains/continuity/continuity.models';
import { ContinuityRepository } from '../repositories/continuity.repository';

/** Kept as a named export for the repository boundary regression tests. */
export const normalizeSnapshot = normalizeContinuitySnapshot;

@Injectable({ providedIn: 'root' })
export class SupabaseContinuityRepository extends ContinuityRepository {
  async getSnapshot(projectId: string): Promise<ContinuityContext> {
    const { data, error } = await supabase.rpc('continuity_snapshot', { target_project_id: projectId });
    if (error) throw error;
    return normalizeContinuitySnapshot(data);
  }
}
