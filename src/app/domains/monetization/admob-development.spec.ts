import '@angular/compiler';
import {Injector,runInInjectionContext} from '@angular/core';
import {describe,it,expect,vi} from 'vitest';
import {ConsentPort} from './consent.port';
import {SessionService} from '../../core/services';
import {RewardSessionRepository} from '../../data/repositories/reward-session.repository';
import {AdMobAdsAdapter} from './admob.adapter';
import {EntitlementsService} from './entitlements.service';
const sdk=vi.hoisted(()=>({initialize:vi.fn(async()=>{}),prepareRewardVideoAd:vi.fn(async()=>{}),showRewardVideoAd:vi.fn(async()=>({amount:1}))}));
vi.mock('../../core/services',()=>({SessionService:class{}}));
vi.mock('./admob.plugin',()=>({AdMobPlugin:sdk,adMobAvailable:()=>true}));
vi.mock('../../../environments/environment',()=>({environment:{production:false,adMob:{mode:'PRODUCTION',appId:'ca-app-pub-0000000000000000~7494262389',rewardedUnitId:'ca-app-pub-0000000000000000/9141678137'}}}));
describe('development always uses demo creatives even if real units were copied into a local override',()=>{
 it('never sends the real rewarded unit to the SDK from a non-production build',async()=>{
  const adapter=runInInjectionContext(Injector.create({providers:[{provide:EntitlementsService,useValue:{mayRequestAds:()=>true}},{provide:ConsentPort,useValue:{gather:async()=>({canRequestAds:true}),canRequestAds:()=>true,error:()=>null}},{provide:SessionService,useValue:{user:()=>({id:'qa-account'})}},{provide:RewardSessionRepository,useValue:{begin:async()=> 'qa-session'}}]}),()=>new AdMobAdsAdapter());
  await adapter.initialize();await adapter.showRewarded('ROULETTE_SPIN');expect(sdk.prepareRewardVideoAd).toHaveBeenCalledWith(expect.objectContaining({adId:'ca-app-pub-3940256099942544/5224354917',isTesting:true}));
  adapter.configure({mode:'PRODUCTION',appId:'ca-app-pub-0000000000000000~7494262389',rewardedUnitId:'ca-app-pub-0000000000000000/9141678137'});await adapter.showRewarded('ROULETTE_SPIN');expect(sdk.prepareRewardVideoAd.mock.calls.every(call=>(call as unknown as [{isTesting:boolean}])[0].isTesting)).toBe(true);
 });
});
