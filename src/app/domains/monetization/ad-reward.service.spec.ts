import '@angular/compiler';
import {Injector,runInInjectionContext,signal} from '@angular/core';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {SessionService} from '../../core/services';
import {ContextualRewardsRepository} from '../../data/supabase/contextual-rewards.repository';
import {AdRewardService} from './ad-reward.service';
import {AdPolicyService} from './ad-policy.service';
import {EntitlementsService} from './entitlements.service';
vi.mock('../../core/services',()=>({SessionService:class{}}));
afterEach(()=>vi.restoreAllMocks());
function setup(){let actor='a';let premium=false;let completed=0;let owned=false;
 const repository={progress:vi.fn(async()=>[{rewardId:'r',adsRequired:2,adsCompleted:completed,unlocked:owned,unlockedAt:null}]),supporterReward:vi.fn(async()=>{owned=true;}),event:vi.fn(async()=>{})};
 const ads={showRewarded:vi.fn(async()=>{completed++;owned=completed>=2;return {earned:true,rewardKey:'server-session'};})};
 const service=Object.create(AdRewardService.prototype) as AdRewardService;
 Object.assign(service,{repository,session:{user:()=>({id:actor})},ads,entitlements:{adsFree:()=>premium},progress:signal([]),busy:signal(false),message:signal('')});
 return {service,repository,ads,premium:()=>premium=true,switchAccount:()=>actor='b'};
}
describe('contextual reward engine',()=>{
 it('saves first-ad progress without claiming ownership, then rereads permanent server ownership after the second',async()=>{
  const {service,ads}=setup();expect(await service.requestReward('r')).toBe(false);expect(service.completed('r')).toBe(1);expect(service.message()).toContain('1/2');
  expect(await service.requestReward('r')).toBe(true);expect(service.completed('r')).toBe(2);expect(ads.showRewarded).toHaveBeenCalledWith('REWARD_UNLOCK',{rewardId:'r'});
 });
 it('does not request another ad for an already owned reward',async()=>{const {service,ads}=setup();await service.requestReward('r');await service.requestReward('r');ads.showRewarded.mockClear();expect(await service.requestReward('r')).toBe(true);expect(ads.showRewarded).not.toHaveBeenCalled();});
 it('does not increment progress for abandonment or unavailable inventory',async()=>{const {service,ads}=setup();ads.showRewarded.mockResolvedValueOnce({earned:false,rewardKey:null} as never);expect(await service.requestReward('r')).toBe(false);expect(service.completed('r')).toBe(0);});
 it('requires verified backend bypass for Supporter without requesting an ad',async()=>{const {service,ads,repository,premium}=setup();premium();expect(await service.requestReward('r')).toBe(true);expect(repository.supporterReward).toHaveBeenCalledWith('r');expect(ads.showRewarded).not.toHaveBeenCalled();});
 it('keeps the previous progress during a network failure and never grants locally',async()=>{const {service,repository}=setup();await service.requestReward('r');repository.progress.mockRejectedValueOnce(Error('network'));expect(await service.requestReward('r')).toBe(false);expect(service.completed('r')).toBe(1);});
 it('serializes reward requests',async()=>{const {service,ads}=setup();service.busy.set(true);expect(await service.requestReward('r')).toBe(false);expect(ads.showRewarded).not.toHaveBeenCalled();});
});
