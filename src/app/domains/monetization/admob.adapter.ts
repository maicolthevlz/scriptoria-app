import {Injectable,Injector,inject,runInInjectionContext} from '@angular/core';
import {AdsPort,NO_REWARD,type AdFormat,type RewardOutcome,type NativeAdFrame} from './ads.port';
import type {AdPlacement} from './entitlements.models';
import type {RewardTarget} from '../../data/repositories/reward-session.repository';
import type {AdMobEnvironmentConfig} from '../../../environments/environment.interface';
import type {AdMobNativeAdsAdapter} from './admob-native.adapter';

/** Keep the existing AdsPort contract; defer format/SDK code until requested.
 * UMP starts independently and never waits for ad or monetization bootstrap. */
@Injectable({providedIn:'root'})
export class AdMobAdsAdapter extends AdsPort {
 private readonly injector=inject(Injector);
 private delegate?:AdMobNativeAdsAdapter;
 private pending?:Promise<AdMobNativeAdsAdapter>;
 private overrides?:Partial<AdMobEnvironmentConfig>;
 private loadFailed=false;
 private load():Promise<AdMobNativeAdsAdapter>{
  return this.pending??=import('./admob-native.adapter').then(({AdMobNativeAdsAdapter})=>{
   const adapter=runInInjectionContext(this.injector,()=>new AdMobNativeAdsAdapter());
   if(this.overrides)adapter.configure(this.overrides);this.delegate=adapter;this.loadFailed=false;return adapter;
  }).catch(error=>{this.pending=undefined;this.loadFailed=true;throw error;});
 }
 private async call<T>(action:(adapter:AdMobNativeAdsAdapter)=>Promise<T>,unavailable:T):Promise<T>{try{return await action(await this.load());}catch{return unavailable;}}
 readonly blocked=()=>this.delegate?.blocked()??this.loadFailed;
 override rewardedFailure():string|null{return this.delegate?.rewardedFailure()??(this.loadFailed?'No se pudo cargar el servicio de anuncios. Puedes seguir utilizando Scriptoria.':null);}
 override async initialize():Promise<void>{await this.call<void>(adapter=>adapter.initialize(),undefined);}
 override isAvailable(format:AdFormat):boolean{return this.delegate?.isAvailable(format)??false;}
 override async showBanner(placement:AdPlacement):Promise<boolean>{return this.call(adapter=>adapter.showBanner(placement),false);}
 override async hideBanner():Promise<void>{await this.delegate?.hideBanner();}
 override async loadNative(placement:AdPlacement):Promise<boolean>{return this.call(adapter=>adapter.loadNative(placement),false);}
 override async hideNative():Promise<void>{await this.delegate?.hideNative();}
 override async positionNative(frame:NativeAdFrame):Promise<void>{await this.delegate?.positionNative(frame);}
 override async showInterstitial(placement:AdPlacement,stillEligible?:()=>boolean):Promise<boolean>{return this.call(adapter=>adapter.showInterstitial(placement,stillEligible),false);}
 override async showRewarded(placement:string,target?:RewardTarget):Promise<RewardOutcome>{return this.call(adapter=>adapter.showRewarded(placement,target),NO_REWARD);}
 override async showRewardedInterstitial(placement:string,target?:RewardTarget):Promise<RewardOutcome>{return this.call(adapter=>adapter.showRewardedInterstitial(placement,target),NO_REWARD);}
 configure(overrides:Partial<AdMobEnvironmentConfig>):void{this.overrides=overrides;this.delegate?.configure(overrides);}
}
