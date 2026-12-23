import '@angular/compiler';
import {describe,it,expect,vi} from 'vitest';
import {signal} from '@angular/core';
import {AdPolicyService} from './ad-policy.service';
import {DEFAULT_AD_RUNTIME_POLICY} from './ad-runtime-policy.models';
import {NO_REWARD} from './ads.port';
const intro=vi.hoisted(()=>vi.fn(async()=>true));
const premiumClaim=vi.hoisted(()=>vi.fn(async()=>({granted:true,rewardKey:'premium:verified-key',message:''})));
vi.mock('./rewarded-interstitial-intro',()=>({confirmRewardedInterstitial:intro}));
vi.mock('../../data/supabase/supabase-premium-rewards',()=>({claimPremiumReward:premiumClaim}));
function setup(){
 intro.mockClear();premiumClaim.mockClear();let allowed=false,premium=false,supporterRight=true,actor='a';
 const ads={initialize:vi.fn(async()=>{}),showRewarded:vi.fn(async()=>NO_REWARD),showRewardedInterstitial:vi.fn(async()=>NO_REWARD),rewardedFailure:()=> 'AdMob no tiene un anuncio disponible.'};
 const refresh=vi.fn(async()=>{allowed=true;});
 const service=Object.create(AdPolicyService.prototype) as AdPolicyService;
 Object.assign(service,{ads,session:{user:()=>({id:actor}),isAuthenticated:()=>true},entitlements:{mayRequestAds:()=>allowed&&!premium,adsFree:()=>premium,isSupporter:()=>premium&&supporterRight,refresh},policy:signal(DEFAULT_AD_RUNTIME_POLICY),rewardedError:signal(''),
  loading:null,runtimeConfig:{load:vi.fn(async()=>null)},telemetry:{record:vi.fn()},fullscreen:async()=>({rewarded:async(task:()=>Promise<unknown>)=>task()})});
 return {service,ads,refresh,allow:()=>{allowed=true;},supporter:()=>{premium=true;},adsFreeOnly:()=>{premium=true;supporterRight=false;},switchAccount:()=>{actor='b';}};
}
describe('explicit rewarded request recovers after startup failures',()=>{
 it('awaits rights verification before initializing AdMob',async()=>{
  const {service,ads,refresh}=setup();await service.showRewarded('ROULETTE_SPIN');
  expect(refresh).toHaveBeenCalledOnce();expect(ads.initialize).toHaveBeenCalledOnce();
  expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(ads.initialize.mock.invocationCallOrder[0]);
  expect(service.rewardedError()).toContain('AdMob');
 });
 it('does not treat a failed verification as permission to request ads',async()=>{
  const {service,ads,refresh}=setup();refresh.mockImplementationOnce(async()=>{});
  expect(await service.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);expect(ads.initialize).not.toHaveBeenCalled();
  await service.showRewarded('ROULETTE_SPIN');expect(ads.initialize).toHaveBeenCalledOnce();
 });
 it('never initializes or requests rewarded ads for an active ads-free Supporter',async()=>{
  const {service,ads,supporter}=setup();supporter();await service.showRewarded('ROULETTE_SPIN');await service.showRewardedInterstitial('ROULETTE_SPIN');expect(ads.initialize).not.toHaveBeenCalled();expect(ads.showRewarded).not.toHaveBeenCalled();expect(ads.showRewardedInterstitial).not.toHaveBeenCalled();expect(intro).not.toHaveBeenCalled();
  expect(premiumClaim).toHaveBeenCalledTimes(2);
 });
 it('returns the server credit key through the normal rewarded path',async()=>{
  const {service,supporter}=setup();supporter();expect(await service.showRewarded('ROULETTE_SPIN')).toEqual({earned:true,rewardKey:'premium:verified-key'});
 });
 it('does not grant Premium rewards merely for an ads-free benefit',async()=>{
  const {service,ads,adsFreeOnly}=setup();adsFreeOnly();expect(await service.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);expect(premiumClaim).not.toHaveBeenCalled();expect(ads.initialize).not.toHaveBeenCalled();
 });
 it('serializes direct Premium taps and discards an old account response',async()=>{
  const {service,supporter,switchAccount}=setup();supporter();let finish!:(value:{granted:boolean;rewardKey:string;message:string})=>void;
  premiumClaim.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const first=service.showRewarded('ROULETTE_SPIN');await vi.waitFor(()=>expect(premiumClaim).toHaveBeenCalledOnce());
  expect(await service.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);switchAccount();finish({granted:true,rewardKey:'a-credit',message:''});
  expect(await first).toEqual(NO_REWARD);
 });
 it('does not reserve or load a rewarded interstitial when the introduction is skipped',async()=>{
  const {service,ads}=setup();intro.mockResolvedValueOnce(false);expect(await service.showRewardedInterstitial('ROULETTE_SPIN')).toEqual(NO_REWARD);expect(ads.initialize).not.toHaveBeenCalled();expect(ads.showRewardedInterstitial).not.toHaveBeenCalled();
 });
 it('uses the same entitlement, policy and fullscreen guard after the introduction is accepted',async()=>{
  const {service,ads}=setup();await service.showRewardedInterstitial('ROULETTE_SPIN');expect(intro).toHaveBeenCalledWith('ROULETTE_SPIN');expect(ads.initialize).toHaveBeenCalledOnce();expect(ads.showRewardedInterstitial).toHaveBeenCalledWith('ROULETTE_SPIN',undefined);
 });
 it('blocks a reward if Supporter rights activate while the SDK is initializing',async()=>{
  const {service,ads,allow,supporter}=setup();allow();ads.initialize.mockImplementationOnce(async()=>{supporter();});expect(await service.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);expect(ads.showRewarded).not.toHaveBeenCalled();
 });
 it('does not open duplicate introductions from repeated taps',async()=>{
  const {service,ads}=setup();let close!:(value:boolean)=>void;intro.mockImplementationOnce(()=>new Promise<boolean>(resolve=>{close=resolve;}));const first=service.showRewardedInterstitial('ROULETTE_SPIN');await vi.waitFor(()=>expect(intro).toHaveBeenCalledOnce());expect(await service.showRewardedInterstitial('ROULETTE_SPIN')).toEqual(NO_REWARD);close(false);await first;expect(ads.showRewardedInterstitial).not.toHaveBeenCalled();
 });
});
