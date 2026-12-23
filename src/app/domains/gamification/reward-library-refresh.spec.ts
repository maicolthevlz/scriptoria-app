import '@angular/compiler';
import {signal} from '@angular/core';
import {describe,expect,it,vi} from 'vitest';
import {RewardPersonalizationService} from './reward-personalization.service';
describe('reward catalog refresh isolation',()=>{
 it('rejects an old account library and does not clear another account loading state',async()=>{
  let userId='a',resolve!:(value:any)=>void;
  const pending=new Promise<any>(done=>resolve=done);
  const controller=Object.create(RewardPersonalizationService.prototype) as RewardPersonalizationService;
  const stats=vi.fn();
  Object.assign(controller,{sessions:{user:()=>({id:userId})},bindRevision:1,localTest:{cachedLibrary:()=>null,active:()=>false,decorateLibrary:(value:any)=>value},repository:{refreshStats:stats,getRewardLibrary:()=>pending},loading:signal(false),library:signal(null),error:signal(null)});
  const task=controller.reload({syncStats:false});userId='b';Object.assign(controller,{bindRevision:2});controller.loading.set(true);
  resolve({equipped:{userId:'a'},definitions:[],unlocked:[]});await task;
  expect(controller.library()).toBeNull();expect(controller.loading()).toBe(true);expect(stats).not.toHaveBeenCalled();
 });
 it('uses the existing repository for a fresh same-account catalog',async()=>{
  const controller=Object.create(RewardPersonalizationService.prototype) as RewardPersonalizationService;
  const catalog={equipped:{userId:'a'},definitions:[],unlocked:[]},stats=vi.fn().mockResolvedValue(undefined);
  Object.assign(controller,{sessions:{user:()=>({id:'a'})},bindRevision:1,localTest:{cachedLibrary:()=>null,active:()=>false,decorateLibrary:(value:any)=>value},repository:{refreshStats:stats,getRewardLibrary:async()=>catalog},loading:signal(false),library:signal(null),error:signal(null)});
  await controller.reload();expect(controller.library()).toEqual(catalog);expect(stats).toHaveBeenCalledWith('a');expect(controller.loading()).toBe(false);
 });
});
