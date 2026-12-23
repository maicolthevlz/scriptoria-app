import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../core/services';
import { RewardSessionRepository } from '../../data/repositories/reward-session.repository';
import { AdMobAdsAdapter } from './admob.adapter';
import { NO_REWARD } from './ads.port';
import { ConsentPort } from './consent.port';
import {EntitlementsService} from './entitlements.service';

const sdk = vi.hoisted(() => ({
  available: vi.fn(() => true), initialize: vi.fn(async () => {}),
  showBanner: vi.fn(async () => {}), removeBanner: vi.fn(async () => {}),
  prepareInterstitial: vi.fn(async () => {}), showInterstitial: vi.fn(async () => {}),
  prepareRewardVideoAd: vi.fn(async () => {}), showRewardVideoAd: vi.fn(async () => ({ amount: 1 })),
  prepareRewardInterstitialAd:vi.fn(async()=>{}),showRewardInterstitialAd:vi.fn(async()=>({amount:1})),
  loadNativeAd:vi.fn(async()=>{}),positionNativeAd:vi.fn(async()=>{}),removeNativeAd:vi.fn(async()=>{}),
}));
vi.mock('../../core/services', () => ({ SessionService: class SessionService {} }));
vi.mock('./admob.plugin', () => ({ AdMobPlugin: sdk, adMobAvailable: sdk.available }));
vi.mock('../../../environments/environment', () => ({ environment: {
  production: true, adMob: { mode: 'PRODUCTION',
    appId: 'ca-app-pub-2420093804560916~9645917116',
    rewardedUnitId: 'ca-app-pub-2420093804560916/8562955648' },
} }));

const appId = 'ca-app-pub-2420093804560916~9645917116';
const rewardedUnitId = 'ca-app-pub-2420093804560916/8562955648';

describe('AdMob real-unit adapter (SDK mocked; no impressions)', () => {
  let gather: ReturnType<typeof vi.fn>;
  let begin: ReturnType<typeof vi.fn>;
  let user: { id: string } | null;
  let adapter: AdMobAdsAdapter;
  let consentAllowed:boolean;
  let adsAllowed:boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    sdk.available.mockReturnValue(true);
    user = { id: 'controlled-test-user' };
    consentAllowed=true;
    adsAllowed=true;
    gather = vi.fn(async () => ({ status: 'OBTAINED', canRequestAds: true, formAvailable: false }));
    begin = vi.fn(async () => 'server-reservation');
    vi.stubGlobal('location',{pathname:'/home'});
    vi.stubGlobal('document', {visibilityState:'visible',querySelector:()=>null, documentElement: { classList: { add: vi.fn(), remove: vi.fn() } } });
    adapter = runInInjectionContext(Injector.create({ providers: [
      { provide: ConsentPort, useValue: { gather,error:()=>null,canRequestAds:()=>consentAllowed } },
      { provide: SessionService, useValue: { user: () => user } },
      {provide:EntitlementsService,useValue:{mayRequestAds:()=>adsAllowed}},
      { provide: RewardSessionRepository, useValue: { begin } },
    ] }), () => new AdMobAdsAdapter());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('initializes production once, after consent, without globally requesting demo ads', async () => {
    await Promise.all([adapter.initialize(), adapter.initialize()]);
    expect(gather).toHaveBeenCalledOnce();
    expect(sdk.initialize).toHaveBeenCalledExactlyOnceWith({ initializeForTesting: false, testingDevices: [] });
    expect(gather.mock.invocationCallOrder[0]).toBeLessThan(sdk.initialize.mock.invocationCallOrder[0]);
  });
  it('requests the unchanged real rewarded unit and server SSV reservation, without granting locally', async () => {
    await adapter.initialize();
    expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual({ earned: true, rewardKey: 'server-reservation' });
    expect(begin).toHaveBeenCalledWith('ROULETTE_SPIN');
    expect(sdk.prepareRewardVideoAd).toHaveBeenCalledExactlyOnceWith({ adId: rewardedUnitId, isTesting: false,
      ssv: { userId: 'controlled-test-user', customData: 'server-reservation' } });
  });
  it('recovers on the next explicit attempt after consent could not be resolved', async () => {
    gather.mockResolvedValueOnce({ status: 'UNKNOWN', canRequestAds: false, formAvailable: false });
    await adapter.initialize();
    expect(adapter.blocked()).toBe(true);
    expect(sdk.initialize).not.toHaveBeenCalled();
    await Promise.all([adapter.initialize(), adapter.initialize()]);
    expect(gather).toHaveBeenCalledTimes(2);
    expect(sdk.initialize).toHaveBeenCalledOnce();
    expect(await adapter.showRewarded('ROULETTE_SPIN')).toMatchObject({earned: true});
  });
  it('recovers after a native SDK initialization failure without repeating a successful initialization', async () => {
    sdk.initialize.mockRejectedValueOnce(new Error('transient SDK initialization failure'));
    await adapter.initialize();
    expect(adapter.blocked()).toBe(true);
    await adapter.initialize();
    expect(adapter.isAvailable('REWARDED')).toBe(true);
    await adapter.initialize();
    expect(sdk.initialize).toHaveBeenCalledTimes(2);
  });
  it('contains a rejected consent request and permits a later explicit retry', async () => {
    gather.mockRejectedValueOnce(new Error('transient network failure'));
    await expect(adapter.initialize()).resolves.toBeUndefined();
    expect(adapter.blocked()).toBe(true);
    await adapter.initialize();
    expect(adapter.isAvailable('REWARDED')).toBe(true);
  });
  it('never bypasses unresolved consent across repeated explicit attempts', async () => {
    gather.mockResolvedValue({ status: 'REQUIRED', canRequestAds: false, formAvailable: true });
    await adapter.initialize();
    await adapter.initialize();
    expect(adapter.blocked()).toBe(true);
    expect(sdk.initialize).not.toHaveBeenCalled();
    expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
    expect(begin).not.toHaveBeenCalled();
  });
  it('does not manufacture a banner/interstitial or fall back to demo units', async () => {
    await adapter.initialize();
    expect(await adapter.showBanner('HOME_NATIVE')).toBe(false);
    expect(await adapter.showInterstitial('SESSION_END_INTERSTITIAL')).toBe(false);
    expect(sdk.showBanner).not.toHaveBeenCalled();
    expect(sdk.prepareInterstitial).not.toHaveBeenCalled();
  });
  it('uses explicitly configured real banners and interstitials with isTesting false', async () => {
    const banner = 'ca-app-pub-2420093804560916/1111111111';
    const interstitial = 'ca-app-pub-2420093804560916/2222222222';
    adapter.configure({ mode: 'PRODUCTION', appId, rewardedUnitId,
      bannerDefaultUnitId: banner, interstitialUnitId: interstitial });
    await adapter.initialize();
    expect(await adapter.showBanner('HOME_NATIVE')).toBe(true);
    expect(sdk.showBanner).toHaveBeenCalledWith(expect.objectContaining({ adId: banner, isTesting: false }));
    expect(await adapter.showInterstitial('SESSION_END_INTERSTITIAL')).toBe(true);
    expect(sdk.prepareInterstitial).toHaveBeenCalledWith({ adId: interstitial, isTesting: false });
  });
  it('keeps explicitly registered QA devices safe even with production units', async () => {
    adapter.configure({ mode: 'PRODUCTION', appId, rewardedUnitId, testDeviceIds: ['qa-device-only'] });
    await adapter.initialize();
    expect(sdk.initialize).toHaveBeenCalledWith({ initializeForTesting: true, testingDevices: ['qa-device-only'] });
    await adapter.showRewarded('ROULETTE_SPIN');
    expect(sdk.prepareRewardVideoAd).toHaveBeenCalledWith(expect.objectContaining({ isTesting: false }));
  });
  it('blocks a TEST override in the production environment', async () => {
    adapter.configure({ mode: 'TEST' });
    await adapter.initialize();
    expect(adapter.blocked()).toBe(true);
    expect(sdk.initialize).not.toHaveBeenCalled();
  });
  it('never initializes without consent or on the web', async () => {
    gather.mockResolvedValueOnce({ status: 'UNKNOWN', canRequestAds: false, formAvailable: false });
    await adapter.initialize();
    expect(sdk.initialize).not.toHaveBeenCalled();
    expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
  });
  it('does not contact the mobile SDK on an unsupported web platform', async () => {
    sdk.available.mockReturnValueOnce(false);
    await adapter.initialize();
    expect(gather).not.toHaveBeenCalled();
    expect(sdk.initialize).not.toHaveBeenCalled();
  });
  it('does not show an ad when the server cannot reserve its reward', async () => {
    begin.mockResolvedValueOnce(null);
    await adapter.initialize();
    expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
    expect(sdk.prepareRewardVideoAd).not.toHaveBeenCalled();
  });
  it('preserves identity checks when logout happens during reservation', async () => {
    begin.mockImplementationOnce(async () => { user = null; return 'server-reservation'; });
    await adapter.initialize();
    expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
    expect(sdk.prepareRewardVideoAd).not.toHaveBeenCalled();
  });
  it('no-fill does not fall back to demo ads or fabricate rewards', async () => {
    sdk.prepareRewardVideoAd.mockRejectedValueOnce(new Error('no-fill'));
    await adapter.initialize();
    expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
    expect(sdk.prepareRewardVideoAd).toHaveBeenCalledOnce();
    expect(sdk.showRewardVideoAd).not.toHaveBeenCalled();
    expect(adapter.rewardedFailure()).toContain('AdMob no tiene');
  });
  it('stops all new ad requests after UMP withdraws permission and does not reinitialize a successful SDK',async()=>{
    await adapter.initialize();consentAllowed=false;
    expect(adapter.isAvailable('BANNER')).toBe(false);expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);expect(sdk.prepareRewardVideoAd).not.toHaveBeenCalled();
    consentAllowed=true;await adapter.initialize();expect(sdk.initialize).toHaveBeenCalledOnce();
  });
  it('loads rewarded interstitials through the same server reservation and SSV contract',async()=>{
    const unit='ca-app-pub-2420093804560916/3333333333';adapter.configure({mode:'PRODUCTION',appId,rewardedUnitId,rewardedInterstitialUnitId:unit});await adapter.initialize();
    expect(await adapter.showRewardedInterstitial('ROULETTE_SPIN')).toEqual({earned:true,rewardKey:'server-reservation'});
    expect(sdk.prepareRewardInterstitialAd).toHaveBeenCalledWith({adId:unit,isTesting:false,ssv:{userId:'controlled-test-user',customData:'server-reservation'}});
    expect(sdk.prepareRewardVideoAd).not.toHaveBeenCalled();
  });
  it('explains an expired reservation without showing an ad and clears it after recovery',async()=>{
    begin.mockRejectedValueOnce({status:401,message:'JWT expired private-token'});
    await adapter.initialize();expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
    expect(adapter.rewardedFailure()).toContain('sesión');expect(adapter.rewardedFailure()).not.toContain('private-token');
    expect(sdk.prepareRewardVideoAd).not.toHaveBeenCalled();
    expect((await adapter.showRewarded('ROULETTE_SPIN')).earned).toBe(true);expect(adapter.rewardedFailure()).toBeNull();
  });
  it('does not present a prepared reward after the account changes',async()=>{
    await adapter.initialize();sdk.prepareRewardVideoAd.mockImplementationOnce(async()=>{user={id:'another-account'};});expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);expect(sdk.showRewardVideoAd).not.toHaveBeenCalled();
  });
  it('never treats an unconfirmed native reward as earned',async()=>{
    await adapter.initialize();sdk.showRewardVideoAd.mockResolvedValueOnce({amount:0});expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
  });
  it('shares concurrent requests for the same banner instead of requesting duplicate impressions',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,rewardedUnitId,bannerDefaultUnitId:'ca-app-pub-2420093804560916/1111111111'});await adapter.initialize();await Promise.all([adapter.showBanner('HOME_NATIVE'),adapter.showBanner('HOME_NATIVE')]);expect(sdk.showBanner).toHaveBeenCalledOnce();
  });
  it('does not leave a banner visible when navigation hides it during loading',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,rewardedUnitId,bannerDefaultUnitId:'ca-app-pub-2420093804560916/1111111111'});await adapter.initialize();let ready!:()=>void;sdk.showBanner.mockImplementationOnce(()=>new Promise<void>(resolve=>{ready=resolve;}));const pending=adapter.showBanner('HOME_NATIVE');await vi.waitFor(()=>expect(sdk.showBanner).toHaveBeenCalledOnce());await adapter.hideBanner();ready();expect(await pending).toBe(false);expect(sdk.removeBanner).toHaveBeenCalled();
  });
  it('also cancels a queued banner request when the destination is left before loading finishes',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,rewardedUnitId,bannerDefaultUnitId:'ca-app-pub-2420093804560916/1111111111'});await adapter.initialize();let ready!:()=>void;sdk.showBanner.mockImplementationOnce(()=>new Promise<void>(resolve=>{ready=resolve;}));const first=adapter.showBanner('HOME_NATIVE');await vi.waitFor(()=>expect(sdk.showBanner).toHaveBeenCalledOnce());const next=adapter.showBanner('LIBRARY_NATIVE');await Promise.resolve();await adapter.hideBanner();ready();expect(await first).toBe(false);expect(await next).toBe(false);expect(sdk.showBanner).toHaveBeenCalledOnce();
  });
  it('cancels a loaded interstitial if navigation enters the manuscript during loading',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,interstitialUnitId:'ca-app-pub-2420093804560916/1111111111'});await adapter.initialize();
    sdk.prepareInterstitial.mockImplementationOnce(async()=>{location.pathname='/projects/p/documents/d/write';});
    expect(await adapter.showInterstitial('SESSION_END_INTERSTITIAL')).toBe(false);expect(sdk.showInterstitial).not.toHaveBeenCalled();
  });
  it('does not present an interstitial if rights become ads-free during loading',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,interstitialUnitId:'ca-app-pub-2420093804560916/1111111111'});await adapter.initialize();
    sdk.prepareInterstitial.mockImplementationOnce(async()=>{adsAllowed=false;});
    expect(await adapter.showInterstitial('SESSION_END_INTERSTITIAL')).toBe(false);expect(sdk.showInterstitial).not.toHaveBeenCalled();
  });
  it('does not initialize the SDK for Supporter or unresolved rights even with valid UMP',async()=>{
    adsAllowed=false;await adapter.initialize();expect(sdk.initialize).not.toHaveBeenCalled();expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);
  });
  it('does not present a rewarded ad after a Supporter upgrade during loading',async()=>{
    await adapter.initialize();sdk.prepareRewardVideoAd.mockImplementationOnce(async()=>{adsAllowed=false;});expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);expect(sdk.showRewardVideoAd).not.toHaveBeenCalled();
  });
  it('keeps Native Advanced off in release until its explicit device-QA flag is enabled',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,nativeHomeUnitId:'ca-app-pub-2420093804560916/1111111111'});await adapter.initialize();expect(await adapter.loadNative('HOME_NATIVE')).toBe(false);expect(sdk.loadNativeAd).not.toHaveBeenCalled();
  });
  it('uses the existing plugin NativeAdView extension after consent and rights checks',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,nativeEnabled:true,nativeHomeUnitId:'ca-app-pub-2420093804560916/1111111111',rewardedUnitId});await adapter.initialize();expect(await adapter.loadNative('HOME_NATIVE')).toBe(true);
    expect(sdk.loadNativeAd).toHaveBeenCalledWith({adId:'ca-app-pub-2420093804560916/1111111111',isTesting:false,label:'Publicidad'});
    const frame={x:10,y:80,width:300,height:440,viewportWidth:390,viewportHeight:844,visible:true};adsAllowed=false;await adapter.positionNative(frame);expect(sdk.positionNativeAd).toHaveBeenCalledWith({...frame,visible:false});
  });
  it('removes a native ad loaded after its route was abandoned',async()=>{
    adapter.configure({mode:'PRODUCTION',appId,nativeEnabled:true,nativeHomeUnitId:'ca-app-pub-2420093804560916/1111111111',rewardedUnitId});await adapter.initialize();sdk.loadNativeAd.mockImplementationOnce(async()=>{location.pathname='/projects/p/documents/d/write';});expect(await adapter.loadNative('HOME_NATIVE')).toBe(false);expect(sdk.removeNativeAd).toHaveBeenCalled();
  });
  it('rejects nonfinite native reward amounts',async()=>{await adapter.initialize();sdk.showRewardVideoAd.mockResolvedValueOnce({amount:Infinity});expect(await adapter.showRewarded('ROULETTE_SPIN')).toEqual(NO_REWARD);});
});
