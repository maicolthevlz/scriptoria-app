import { describe,expect,it } from 'vitest';
import { PROGRESSION_CACHE_TTL,readProgressionCache,writeProgressionCache } from './progression-offline-cache';
import { PROGRESSION_FEATURES } from './progression-catalog';
function storage(){const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}} as Storage;}
const now=Date.parse('2026-10-12T01:00:00Z');
const snapshot={userId:'a',level:20,features:['NAMES','AMBIENCE'],sounds:['rain'],verifiedAt:new Date(now).toISOString()};
describe('advisory offline access, never a wallet/grant authority',()=>{
 it('restores the expanded catalog, not the old ten-key limit',()=>{const s=storage();const features=Object.keys(PROGRESSION_FEATURES);expect(features).toHaveLength(66);writeProgressionCache(s,'a',{...snapshot,features});expect(readProgressionCache(s,'a',now)?.['features']).toEqual(features);});
 it('rejects duplicate keys in an offline snapshot',()=>{const s=storage();writeProgressionCache(s,'a',{...snapshot,features:['OFFLINE_PROMPTS','OFFLINE_PROMPTS']});expect(readProgressionCache(s,'a',now)).toBeNull();});
 it('restores a bounded same-account snapshot after reload',()=>{const s=storage();writeProgressionCache(s,'a',snapshot);expect(readProgressionCache(s,'a',now+1000)).toMatchObject({...snapshot,offline:true});});
 it('isolates two accounts and relogin',()=>{const s=storage();writeProgressionCache(s,'a',snapshot);expect(readProgressionCache(s,'b',now)).toBeNull();expect(readProgressionCache(s,'a',now)).not.toBeNull();});
 it('never persists balances, purchases or manuscript data',()=>{const s=storage();writeProgressionCache(s,'a',{...snapshot,balance:50000,purchases:['fake'],document:'private'});const cached=readProgressionCache(s,'a',now)!;expect(cached['balance']).toBeUndefined();expect(cached['document']).toBeUndefined();expect(cached['purchases']).toBeUndefined();});
 it('expires and rejects clock-skewed/invalid snapshots',()=>{const s=storage();writeProgressionCache(s,'a',snapshot);expect(readProgressionCache(s,'a',now+PROGRESSION_CACHE_TTL+1)).toBeNull();expect(readProgressionCache(s,'a',now-120000)).toBeNull();writeProgressionCache(s,'a',{...snapshot,features:['made-up']});expect(readProgressionCache(s,'a',now)).toBeNull();});
 it('storage failures and foreign snapshots never grant anything',()=>{const s=storage();writeProgressionCache(s,'a',{...snapshot,userId:'b'});expect(readProgressionCache(s,'a',now)).toBeNull();expect(readProgressionCache({getItem:()=>{throw Error('disabled');}} as unknown as Storage,'a',now)).toBeNull();});
});
