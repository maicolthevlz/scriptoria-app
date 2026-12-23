import { RewardDefinition } from './gamification.models';
import { BASE_WRITING_FEATURES, EXTRA_WRITING_FEATURES } from './writing-reward-features';
import { CREATIVE_WORKSHOP_FEATURES } from './creative-workshop-features';
import {SMART_WRITER_FEATURES} from './smart-writer-features';
export {isProgressionFeature} from './progression-feature-keys';

/** Presentation only. Ownership comes from user_rewards, never a client level. */
export const PROGRESSION_MILESTONES = {
  NAMES: {level:5,name:'Generador de nombres',price:180},
  HEATMAP: {level:10,name:'Heatmap de escritura',price:350},
  AMBIENCE: {level:15,name:'Sonidos de escritura',price:500},
  ADVANCED_SEARCH: {level:20,name:'Buscar y reemplazar avanzado',price:750},
  FLOATING_NOTES: {level:25,name:'Notas flotantes avanzadas',price:1000},
  DICTATION: {level:30,name:'Dictado por voz',price:1300},
  ADVANCED_TTS: {level:35,name:'Lectura en voz alta avanzada',price:1600},
  GEMINI: {level:40,name:'Gemini en La Musa',price:null},
  RHYTHM: {level:45,name:'Mapa de ritmo avanzado',price:2000},
  MASTER_PACK: {level:50,name:'Master Writer Pack',price:null},
} as const;
export const PROGRESSION_FEATURES = {...PROGRESSION_MILESTONES,...BASE_WRITING_FEATURES,...EXTRA_WRITING_FEATURES,...CREATIVE_WORKSHOP_FEATURES,...SMART_WRITER_FEATURES} as const;
export type ProgressionFeature = keyof typeof PROGRESSION_FEATURES;
export function levelInkReward(level:number):number {
  if (!Number.isInteger(level)||level<1||level>50) return 0;
  return level===1 ? 25 : level%5===0 ? Math.min(150,25+level*2) : 10+Math.floor(level/5)*5;
}
/** Display of the existing server achievement trigger; never a grant API. */
export function achievementInkReward(xpReward:number):number {
  return xpReward>=200 ? 120 : xpReward>=75 ? 70 : xpReward>=30 ? 40 : 20;
}
export function inkPurchasePrice(reward:RewardDefinition):number|null {
  if (!reward.isPermanent || !['LEVEL','TINTA'].includes(reward.unlockRule)
    || ['PREMIUM','FOUNDER','ACHIEVEMENT'].includes(reward.origin)
    || (reward.origin==='EVENT' && !(reward.kind==='MASCOT_ACCESSORY' && reward.unlockRule==='TINTA')
      && !(reward.unlockRule==='TINTA' && reward.config['unlockPolicyVersion']===1 && reward.config['unlockSource']==='SHOP'))) return null;
  const price=reward.config['ink_price'];
  return typeof price==='number' && Number.isInteger(price) && price>0 && price<=100000 ? price : null;
}
/** Read-only store projection. The protected purchase RPC remains authoritative. */
export function tintaStoreRewards(
  rewards: readonly RewardDefinition[],
  ownedIds: ReadonlySet<string> = new Set(),
  now = Date.now(),
): RewardDefinition[] {
  const candidates = rewards.filter(reward => {
    if (inkPurchasePrice(reward) === null) return false;
    const from = reward.availableFrom ? Date.parse(reward.availableFrom) : -Infinity;
    const until = reward.availableUntil ? Date.parse(reward.availableUntil) : Infinity;
    return from <= now && now < until;
  }).sort((a, b) => Number(ownedIds.has(b.id)) - Number(ownedIds.has(a.id))
    || a.sortOrder - b.sortOrder || a.key.localeCompare(b.key));
  const identities = new Set<string>();
  return candidates.filter(reward => {
    const token = reward.config['token'];
    const identity = reward.kind === 'PROFILE_BACKGROUND' && typeof token === 'string'
      ? `${reward.kind}:${token}` : reward.id;
    if (identities.has(identity)) return false;
    identities.add(identity);
    return true;
  });
}
export function progressionLevels(from=0,to=50) {
  if(!Number.isFinite(from)||!Number.isFinite(to))return [];
  const lo=Math.max(0,Math.min(50,Math.trunc(from))),hi=Math.max(lo,Math.min(50,Math.trunc(to)));
  return Array.from({length:hi-lo},(_,index)=>{
    const level=lo+index+1;
    return {level,ink:levelInkReward(level),features:Object.entries(PROGRESSION_MILESTONES).filter(([,item])=>item.level===level).map(([key])=>key as ProgressionFeature)};
  });
}
export function progressionRewardsAt(level:number,rewards:readonly RewardDefinition[]):RewardDefinition[] {
  const sorted=rewards.filter(reward=>reward.unlockRule==='LEVEL' && reward.unlockValue===level)
    .sort((a,b)=>a.sortOrder-b.sortOrder || a.key.localeCompare(b.key));
  const keys=new Set<string>();
  return sorted.filter(reward=>{
    const token=reward.config['token'];
    const identity=typeof token==='string' && reward.kind==='PROFILE_BACKGROUND' ? `${reward.kind}:${token}` : reward.id;
    if(keys.has(identity))return false;keys.add(identity);return true;
  });
}
