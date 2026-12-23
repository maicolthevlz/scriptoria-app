import type {AdMobBridge,AdMobRewardItem} from './admob.plugin';

/** showBanner resolves after request creation, not after its load callback. */
export async function loadBanner(sdk:Pick<AdMobBridge,'addListener'|'showBanner'>,options:Parameters<AdMobBridge['showBanner']>[0],signal:AbortSignal):Promise<boolean>{
 if(signal.aborted)return false;
 if(!sdk.addListener){await sdk.showBanner(options);return !signal.aborted;}
 const handles:{remove():Promise<void>}[]=[];
 let finish!:(loaded:boolean)=>void;
 const loaded=new Promise<boolean>(resolve=>{finish=resolve;});
 const cancel=()=>finish(false),timer=setTimeout(cancel,15000);
 signal.addEventListener('abort',cancel,{once:true});
 try{
  handles.push(await sdk.addListener('bannerAdLoaded',()=>finish(true)));
  handles.push(await sdk.addListener('bannerAdFailedToLoad',cancel));
  if(signal.aborted)finish(false);else void sdk.showBanner(options).catch(cancel);
  return await loaded;
 }finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);await Promise.allSettled(handles.map(handle=>handle.remove()));}
}

/** Plugin 7.2 resolves showInterstitial before dismissal as well. */
export async function presentInterstitial(sdk:Pick<AdMobBridge,'addListener'|'showInterstitial'>):Promise<boolean>{
 if(!sdk.addListener){await sdk.showInterstitial();return true;}
 const handles:{remove():Promise<void>}[]=[];
 let finish!:(shown:boolean)=>void;
 const dismissed=new Promise<boolean>(resolve=>{finish=resolve;});
 try{
  handles.push(await sdk.addListener('interstitialAdDismissed',()=>finish(true)));
  handles.push(await sdk.addListener('interstitialAdFailedToShow',()=>finish(false)));
  void sdk.showInterstitial().catch(()=>finish(false));
  return await dismissed;
 }finally{await Promise.allSettled(handles.map(handle=>handle.remove()));}
}

/** Plugin 7 resolves showRewardVideoAd only on reward. Dismiss/failure are
 * separate events; without these, the fullscreen lease can remain held forever. */
export async function presentRewarded(sdk:Pick<AdMobBridge,'addListener'|'showRewardVideoAd'>):Promise<AdMobRewardItem>{
 return present(sdk,()=>sdk.showRewardVideoAd(),'onRewardedVideoAd');
}
export async function presentRewardedInterstitial(sdk:Pick<AdMobBridge,'addListener'|'showRewardInterstitialAd'>):Promise<AdMobRewardItem>{
 return present(sdk,()=>sdk.showRewardInterstitialAd(),'onRewardedInterstitialAd');
}
async function present(sdk:Pick<AdMobBridge,'addListener'>,show:()=>Promise<AdMobRewardItem>,prefix:'onRewardedVideoAd'|'onRewardedInterstitialAd'):Promise<AdMobRewardItem>{
 if(!sdk.addListener)return show();
 const handles:{remove():Promise<void>}[]=[];
 let finish!:(item:AdMobRewardItem)=>void;
 // Resolve failure events as an empty reward, not a rejected unobserved promise
 // while listener registration is still in progress.
  const lifecycle=new Promise<AdMobRewardItem>(resolve=>{finish=resolve;});
  let earned:AdMobRewardItem={};
 try{
  handles.push(await sdk.addListener(`${prefix}Dismissed`,()=>finish(earned)));
  handles.push(await sdk.addListener(`${prefix}FailedToShow`,()=>finish({})));
  handles.push(await sdk.addListener(`${prefix}Reward`,item=>{if(item&&Number.isFinite(item.amount)&&(item.amount??0)>0)earned=item;}));
  // Plugin 7.2 resolves show() at OnUserEarnedReward, before dismissal. Keep
  // the fullscreen lease until close so a second tap cannot overlap another ad.
  void show().then(item=>{if(Number.isFinite(item?.amount)&&(item.amount??0)>0)earned=item;},()=>finish({}));
  return await lifecycle;
 }finally{
  await Promise.allSettled(handles.map(handle=>handle.remove()));
 }
}
