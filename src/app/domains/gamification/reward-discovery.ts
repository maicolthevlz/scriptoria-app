import type {RewardDefinition} from './gamification.models';
export const MINIMUM_AD_REWARDS_PER_CATEGORY=2;
export type RewardDiscoveryState='SECRET'|'DISCOVERED'|'LOCKED'|'IN_PROGRESS'|'UNLOCKED'|'EQUIPPED';
export function rewardCollectionCategory(reward:RewardDefinition):string{
 if(typeof reward.config['sound']==='string')return 'SOUND';
 if(typeof reward.config['cardBackgroundId']==='string')return 'CARD_BACKGROUND';
 if(typeof reward.config['titleId']==='string')return 'TITLE';
 return reward.kind;
}
export function rewardDiscoveryState(discovered:boolean,owned:boolean,equipped:boolean,adsCompleted:number):RewardDiscoveryState{
 if(!discovered)return 'SECRET';if(equipped&&owned)return 'EQUIPPED';if(owned)return 'UNLOCKED';return adsCompleted>0?'IN_PROGRESS':'LOCKED';
}
export function nearbyAdRewards(definitions:readonly RewardDefinition[],owned:ReadonlySet<string>,categories:readonly string[],completed:(id:string)=>number):RewardDefinition[]{
 return definitions.filter(r=>r.unlockRule==='REWARDED_ADS'&&!owned.has(r.id)&&(!categories.length||categories.includes(rewardCollectionCategory(r))))
 .sort((a,b)=>completed(b.id)-completed(a.id)||a.sortOrder-b.sortOrder).slice(0,3);
}
