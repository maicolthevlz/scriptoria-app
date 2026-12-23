export interface EconomyPolicy {
  readonly version:'1.0'; readonly userId:string; readonly freeImagesPerCategory:number;
  readonly unverifiedLegacyRewards:number; readonly canConfigure:boolean;
}
export function parseEconomyPolicy(value:unknown):EconomyPolicy|null {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const p=value as Record<string,unknown>;
  if(p['version']!=='1.0'||typeof p['userId']!=='string'||p['essentialAccess']!=='ALWAYS'||p['transferable']!==false
    ||!Number.isSafeInteger(p['freeImagesPerCategory'])||Number(p['freeImagesPerCategory'])<1||Number(p['freeImagesPerCategory'])>100
    ||!Number.isSafeInteger(p['unverifiedLegacyRewards'])||Number(p['unverifiedLegacyRewards'])<0)return null;
  return {version:'1.0',userId:p['userId'],freeImagesPerCategory:Number(p['freeImagesPerCategory']),unverifiedLegacyRewards:Number(p['unverifiedLegacyRewards']),canConfigure:p['canConfigure']===true};
}
