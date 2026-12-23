import {describe,it,expect} from 'vitest';
import {rewardCollectionCategory,rewardDiscoveryState,nearbyAdRewards} from './reward-discovery';
import {manageableStoreRewards} from './reward-store-presentation';
import type {RewardDefinition} from './gamification.models';
const reward=(id:string,config:Record<string,unknown>={}):RewardDefinition=>({id,key:id,name:id,description:'',icon:'star',kind:'THEME',rarity:'RARE',unlockRule:'REWARDED_ADS',unlockValue:2,unlockAchievementKey:null,config,previewAssetKey:null,sortOrder:1,origin:'REWARDED_AD',requirement:null,isPermanent:true,availableFrom:null,availableUntil:null});
describe('progressive reward discovery',()=>{
 it('represents secret, partial progress, permanent ownership and equipment separately',()=>{
  expect(rewardDiscoveryState(false,false,false,0)).toBe('SECRET');expect(rewardDiscoveryState(true,false,false,0)).toBe('LOCKED');expect(rewardDiscoveryState(true,false,false,1)).toBe('IN_PROGRESS');expect(rewardDiscoveryState(true,true,false,2)).toBe('UNLOCKED');expect(rewardDiscoveryState(true,true,true,2)).toBe('EQUIPPED');
 });
 it('recognizes actual subcategories instead of treating all FEATURE rows as tools',()=>{
  expect(rewardCollectionCategory(reward('sound',{sound:'rain'}))).toBe('SOUND');expect(rewardCollectionCategory(reward('card',{cardBackgroundId:'abstracto-elegante'}))).toBe('CARD_BACKGROUND');expect(rewardCollectionCategory(reward('title',{titleId:'id'}))).toBe('TITLE');
 });
 it('recommends at most three applicable unowned rewards, prioritizing incomplete progress',()=>{
  const definitions=Array.from({length:20},(_,i)=>reward(String(i)));const result=nearbyAdRewards(definitions,new Set(['0']),['THEME'],id=>id==='9'?1:0);expect(result).toHaveLength(3);expect(result[0].id).toBe('9');expect(result.some(r=>r.id==='0')).toBe(false);
 });
 it('keeps AD-only items out of the shop without hiding any purchasable category',()=>{
  const definitions=Array.from({length:100},(_,i)=>({...reward(String(i),{ink_price:100}),unlockRule:'TINTA' as const}));
  definitions.push(reward('ad') as typeof definitions[number]);const catalogue=manageableStoreRewards(definitions,new Set(),Date.parse('2026-10-24'));expect(catalogue).toHaveLength(100);expect(catalogue.some(r=>r.id==='ad')).toBe(false);expect(manageableStoreRewards(definitions,new Set(),Date.parse('2026-10-25'))).toEqual(catalogue);
 });
});
