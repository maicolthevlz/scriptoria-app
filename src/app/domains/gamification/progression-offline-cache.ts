import { PROGRESSION_FEATURE_KEYS, isProgressionFeature } from './progression-feature-keys';
import { AMBIENCE_KEYS } from '../../shared/sound/ambience';

// Advisory local-tool snapshot only. No balance, grants, purchase authority or AI rights.
export const PROGRESSION_CACHE_TTL=24*60*60*1000;
const prefix='scriptoria.progression.v2.';
export function readProgressionCache(storage:Storage,userId:string,now=Date.now()):Record<string,unknown>|null {
  try {
    const raw=storage.getItem(prefix+userId);if(!raw || raw.length>12000)return null;
    const value=JSON.parse(raw) as Record<string,unknown>;
    const at=Date.parse(String(value['verifiedAt']));
    if(value['userId']!==userId || !Number.isFinite(at) || at>now+60000 || now-at>PROGRESSION_CACHE_TTL)return null;
    if(!Array.isArray(value['features']) || value['features'].length>PROGRESSION_FEATURE_KEYS.length
      || new Set(value['features']).size!==value['features'].length || !value['features'].every(isProgressionFeature))return null;
    if(!Array.isArray(value['sounds']) || value['sounds'].length>8 || !value['sounds'].every(key=>typeof key==='string' && key!=='none' && (AMBIENCE_KEYS as readonly string[]).includes(key)))return null;
    if(!Number.isInteger(value['level']) || Number(value['level'])<1 || Number(value['level'])>50)return null;
    return {...value,offline:true};
  }catch{return null;}
}
export function writeProgressionCache(storage:Storage,userId:string,value:Record<string,unknown>):void {
  if(value['userId']!==userId)return;
  try { const raw=JSON.stringify({userId,level:value['level'],features:value['features'],sounds:value['sounds'],requirements:value['requirements'],verifiedAt:value['verifiedAt']});
    if(raw.length<=12000)storage.setItem(prefix+userId,raw);
  }catch{/* Cache quota/privacy failures never invalidate real progression. */}
}
