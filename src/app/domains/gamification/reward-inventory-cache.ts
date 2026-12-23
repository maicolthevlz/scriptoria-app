import type {RewardLibrary} from './gamification.models';
const prefix='scriptoria.reward-inventory.v3.';
/** Display cache only. The server still authorizes every grant and equipment mutation. */
export function cacheRewardInventory(actor:string,library:RewardLibrary):void{
 if(library.equipped.userId!==actor||library.unlocked.some(r=>r.userId!==actor))return;
 try{const data=JSON.stringify({actor,library});if(data.length<512000)localStorage.setItem(prefix+actor,data);}catch{}
}
export function cachedRewardInventory(actor:string):RewardLibrary|null{
 try{const raw=localStorage.getItem(prefix+actor);if(!raw||raw.length>512000)return null;const row=JSON.parse(raw);
  return row.actor===actor&&row.library?.equipped?.userId===actor&&Array.isArray(row.library.definitions)&&Array.isArray(row.library.unlocked)&&row.library.unlocked.every((r:{userId:string})=>r.userId===actor)?row.library:null;
 }catch{return null;}
}
