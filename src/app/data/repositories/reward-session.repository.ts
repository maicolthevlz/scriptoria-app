export interface RewardTarget { readonly rewardId?: string; readonly mediaId?: string; }
export abstract class RewardSessionRepository {
  abstract begin(placement: string, target?: RewardTarget): Promise<string | null>;
}
