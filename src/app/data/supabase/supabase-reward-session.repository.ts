import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import { RewardSessionRepository, type RewardTarget } from '../repositories/reward-session.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseRewardSessionRepository extends RewardSessionRepository {
  override async begin(placement: string, target?: RewardTarget): Promise<string | null> {
    const { data, error } = target ? await supabase.rpc('begin_contextual_rewarded_session', {target_placement: placement, target_reward_id: target.rewardId ?? null, target_media_id: target.mediaId ?? null})
      : await supabase.rpc('begin_rewarded_ad_session', { target_placement: placement });
    if(error)throw error; // Adapter contains this and presents a safe explanation.
    return typeof data === 'string' ? data : null;
  }
}
