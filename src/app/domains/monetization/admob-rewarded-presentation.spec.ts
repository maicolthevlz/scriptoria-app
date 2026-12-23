import {describe,it,expect,vi} from 'vitest';
import {presentRewarded,presentRewardedInterstitial,presentInterstitial,loadBanner} from './admob-rewarded-presentation';
import type {AdMobBridge,AdMobRewardItem} from './admob.plugin';
function setup(){
 const listeners=new Map<string,(event?:AdMobRewardItem)=>void>();
 const removes:ReturnType<typeof vi.fn>[]=[];
 const sdk={addListener:vi.fn(async(event:string,listener:(event?:AdMobRewardItem)=>void)=>{listeners.set(event,listener);const remove=vi.fn(async()=>{listeners.delete(event);});removes.push(remove);return {remove};}),showRewardVideoAd:vi.fn(()=>new Promise<AdMobRewardItem>(()=>{}))};
 return {sdk,listeners,removes};
}
describe('actual plugin lifecycle contract (no ads requested)',()=>{
 it.each(['onRewardedVideoAdDismissed','onRewardedVideoAdFailedToShow'])('settles %s when the native show promise never resolves, releasing all listeners',async event=>{
  const {sdk,listeners,removes}=setup();const result=presentRewarded(sdk);
  await vi.waitFor(()=>expect(sdk.showRewardVideoAd).toHaveBeenCalledOnce());listeners.get(event)!();
  expect(await result).toEqual({});expect(removes).toHaveLength(3);expect(removes.every(remove=>remove.mock.calls.length===1)).toBe(true);
  // A later explicit request installs fresh listeners and is not stuck.
  sdk.showRewardVideoAd.mockResolvedValueOnce({amount:1});const second=presentRewarded(sdk);await vi.waitFor(()=>expect(sdk.showRewardVideoAd).toHaveBeenCalledTimes(2));listeners.get('onRewardedVideoAdDismissed')!();expect(await second).toEqual({amount:1});
 });
 it('preserves a verified native reward event even if dismissal follows immediately',async()=>{
  const {sdk,listeners}=setup();const result=presentRewarded(sdk);await vi.waitFor(()=>expect(sdk.showRewardVideoAd).toHaveBeenCalledOnce());
  listeners.get('onRewardedVideoAdReward')!({amount:1});listeners.get('onRewardedVideoAdDismissed')!();expect(await result).toEqual({amount:1});
 });
 it('cleans up listeners after a native presentation rejection',async()=>{
  const {sdk,removes}=setup();sdk.showRewardVideoAd.mockRejectedValueOnce(Error('show failed'));
  expect(await presentRewarded(sdk)).toEqual({});expect(removes.every(remove=>remove.mock.calls.length===1)).toBe(true);
 });
 it('cleans up partially registered listeners if registration fails',async()=>{
  const {sdk,removes}=setup();const first=sdk.addListener.getMockImplementation()!;
  sdk.addListener.mockImplementationOnce(first).mockRejectedValueOnce(Error('registration failed'));
  await expect(presentRewarded(sdk)).rejects.toThrow('registration failed');expect(removes).toHaveLength(1);expect(removes[0]).toHaveBeenCalledOnce();expect(sdk.showRewardVideoAd).not.toHaveBeenCalled();
 });
 it('keeps the fullscreen lease after reward until the native dismissal event',async()=>{
  const {sdk,listeners}=setup();let settled=false;const result=presentRewarded(sdk).then(item=>{settled=true;return item;});await vi.waitFor(()=>expect(sdk.showRewardVideoAd).toHaveBeenCalledOnce());listeners.get('onRewardedVideoAdReward')!({amount:1});await Promise.resolve();expect(settled).toBe(false);listeners.get('onRewardedVideoAdDismissed')!();expect(await result).toEqual({amount:1});
 });
 it('also waits for rewarded-interstitial dismissal, preserving its confirmed reward',async()=>{
  const {sdk,listeners}=setup();const native={...sdk,showRewardInterstitialAd:vi.fn(async()=>({amount:1}))};let settled=false;const result=presentRewardedInterstitial(native).then(value=>{settled=true;return value;});
  await vi.waitFor(()=>expect(native.showRewardInterstitialAd).toHaveBeenCalledOnce());expect(settled).toBe(false);listeners.get('onRewardedInterstitialAdDismissed')!();expect(await result).toEqual({amount:1});
 });
 it.each(['interstitialAdDismissed','interstitialAdFailedToShow'])('keeps the automatic fullscreen lease until %s',async event=>{
  const {sdk,listeners,removes}=setup();const native={...sdk,showInterstitial:vi.fn(async()=>{})};let settled=false;
  const result=presentInterstitial(native).then(value=>{settled=true;return value;});await vi.waitFor(()=>expect(native.showInterstitial).toHaveBeenCalledOnce());expect(settled).toBe(false);
  listeners.get(event)!();expect(await result).toBe(event==='interstitialAdDismissed');expect(removes.every(remove=>remove.mock.calls.length===1)).toBe(true);
 });
 it.each(['bannerAdLoaded','bannerAdFailedToLoad'])('reports banner state from %s, never from request creation',async event=>{
  const {sdk,listeners,removes}=setup();const native={...sdk,showBanner:vi.fn(async()=>{})};let settled=false;
  const result=loadBanner(native,{adId:'demo'},new AbortController().signal).then(value=>{settled=true;return value;});await vi.waitFor(()=>expect(native.showBanner).toHaveBeenCalledOnce());expect(settled).toBe(false);
  listeners.get(event)!();expect(await result).toBe(event==='bannerAdLoaded');expect(removes.every(remove=>remove.mock.calls.length===1)).toBe(true);
 });
 it('cancels a pending banner immediately when its route is left',async()=>{
  const {sdk,removes}=setup();const native={...sdk,showBanner:vi.fn(async()=>{})},controller=new AbortController();
  const result=loadBanner(native,{adId:'demo'},controller.signal);await vi.waitFor(()=>expect(native.showBanner).toHaveBeenCalledOnce());controller.abort();expect(await result).toBe(false);expect(removes.every(remove=>remove.mock.calls.length===1)).toBe(true);
 });
});
