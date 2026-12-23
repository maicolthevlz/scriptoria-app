/** Presentation of the existing server inventory, never an ownership authority. */
export interface UnlockProgress {rewardId:string;requirement:string;current:number;required:number;owned:boolean;}
export function parseUnlockProgress(value:unknown,actor:string):Readonly<Record<string,UnlockProgress>>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid unlock snapshot');
 const snapshot=value as Record<string,unknown>;
 if(snapshot['userId']!==actor||!Array.isArray(snapshot['items'])||snapshot['items'].length>5000)throw Error('Invalid unlock actor');
 const result:Record<string,UnlockProgress>=Object.create(null);
 for(const row of snapshot['items']){
  if(!row||typeof row.rewardId!=='string'||typeof row.requirement!=='string'||row.requirement.length>500
   ||!Number.isFinite(row.current)||!Number.isFinite(row.required)||row.current<0||row.required<=0||typeof row.owned!=='boolean')continue;
  result[row.rewardId]={rewardId:row.rewardId,requirement:row.requirement,current:row.current,required:row.required,owned:row.owned};
 }
 return result;
}
export function unlockProgressPercent(progress:UnlockProgress):number{return Math.min(100,Math.max(0,Math.floor(progress.current/progress.required*100)));}
