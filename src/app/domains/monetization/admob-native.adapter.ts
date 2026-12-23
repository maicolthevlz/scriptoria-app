import { Injectable, Injector, inject, signal } from '@angular/core';

import { SessionService } from '../../core/services';
import { RewardSessionRepository, type RewardTarget } from '../../data/repositories/reward-session.repository';
import { environment } from '../../../environments/environment';
import { AdMobEnvironmentConfig } from '../../../environments/environment.interface';
import { AdFormat, AdsConfig, AdsPort, NO_REWARD, RewardOutcome, resolveAdsConfig, type NativeAdFrame } from './ads.port';
import {EntitlementsService} from './entitlements.service';
import {automaticAdSurfaceSafe} from './ad-surface-policy';
import {criticalAdFlowActive} from './ad-critical-flow';
import {uiText} from '../../shared/i18n/ui-locale';
import { AdMobPlugin, adMobAvailable } from './admob.plugin';
import { ConsentPort, mayInitializeAds } from './consent.port';
import { AdPlacement } from './entitlements.models';
import type { AdFailurePhase } from './ad-failure';

/* ═══════════════════════════════════════════════════════════════════
   ADAPTADOR ADMOB

   Ninguna petición lleva contenido del usuario. La firma del puerto solo
   admite un `AdPlacement`, que es una enumeración cerrada de tres superficies;
   no hay ningún parámetro por el que un manuscrito, una idea, un personaje o
   un hallazgo de revisión pudiera llegar al proveedor. La garantía es
   estructural, no una promesa en un comentario.

   Writer Mode no aparece en `AdPlacement` y por tanto no es expresable.
   ═══════════════════════════════════════════════════════════════════ */

type AdsState = 'IDLE' | 'READY' | 'BLOCKED';

@Injectable({ providedIn: 'root' })
export class AdMobNativeAdsAdapter extends AdsPort {
  private readonly injector=inject(Injector);
  private bannerListener=false;
  private sdkInitialized=false;
  private readonly consent = inject(ConsentPort);
  private readonly session = inject(SessionService);
  private readonly entitlements = inject(EntitlementsService);
  private readonly rewardSessions = inject(RewardSessionRepository);
  private readonly config = signal<AdsConfig>(resolveAdsConfig(environment.production?environment.adMob:{...environment.adMob,mode:'TEST'}, environment.production));
  private readonly state = signal<AdsState>('IDLE');
  private activeBannerPlacement: AdPlacement | null = null;
  private bannerRevision=0;
  private bannerPending:{placement:AdPlacement;promise:Promise<boolean>}|null=null;
  private failure: string | null = null;
  private nativeRevision=0;
  private bannerAbort:AbortController|null=null;
  override rewardedFailure(): string | null { return this.failure; }
  private async explainFailure(error:unknown,phase:AdFailurePhase):Promise<void>{
    this.failure=(await import('./ad-failure')).adFailureMessage(error,phase);
  }

  /** Expuesto para Ajustes: permite explicar por qué no hay anuncios. */
  readonly blocked = () => this.state() === 'BLOCKED';

  private starting: Promise<void> | null = null;

  override async initialize(): Promise<void> {
    if (this.state() === 'READY'&&this.consent.canRequestAds()) return;
    if(this.state()==='READY')this.state.set('BLOCKED');
    // Varias superficies pueden pedir un anuncio a la vez al abrir la app; sin
    // esto se lanzarían dos inicializaciones y dos formularios de consentimiento.
    // Share only the attempt in flight. A transient UMP/network/SDK failure
    // must not cache BLOCKED for the lifetime of the application. A later
    // explicit request still passes through consent before touching the SDK.
    this.starting ??= this.start()
      .catch(async error => { await this.explainFailure(error,'CONSENT');this.state.set('BLOCKED'); })
      .finally(() => { this.starting = null; });
    await this.starting;
  }

  private async start(): Promise<void> {
    if (!this.entitlements.mayRequestAds() || !this.config().enabled || !adMobAvailable()) {
      this.failure='Los anuncios móviles no están disponibles en esta instalación o su configuración está incompleta.';
      this.state.set('BLOCKED');
      return;
    }

    // El consentimiento va primero. Si no autoriza, el SDK no llega a arrancar.
    const consent = await this.consent.gather({force:this.state()==='BLOCKED'});
    if (!mayInitializeAds(consent) || !this.entitlements.mayRequestAds()) {
      this.failure=this.consent.error()??null;
      if(!this.failure)await this.explainFailure(null,'CONSENT');
      await this.hideBanner();
      this.state.set('BLOCKED');
      return;
    }

    try {
      if(this.sdkInitialized){this.state.set('READY');this.failure=null;return;}
      const config = this.config();
      await AdMobPlugin.initialize({
        // Register only explicit QA devices, also when they use real units.
        // isTesting below controls demo creatives, not this device allowlist.
        initializeForTesting: config.testDeviceIds.length > 0,
        testingDevices: [...config.testDeviceIds],
      });
      this.sdkInitialized=true;
      this.state.set('READY');
      this.failure=null;
      if(!this.bannerListener && AdMobPlugin.addListener){
        try{
          await AdMobPlugin.addListener('bannerAdImpression',()=>{
            const placement=this.activeBannerPlacement;
            if(placement)void import('../../data/supabase/contextual-rewards.repository').then(({ContextualRewardsRepository})=>this.injector.get(ContextualRewardsRepository).event('banner_impression',placement)).catch(()=>{});
          });
          this.bannerListener=true;
        }catch{/* Impression reporting must not prevent ad initialization. */}
      }
    } catch (error) {
      await this.explainFailure(error,'SDK');
      this.state.set('BLOCKED');
    }
  }

  override isAvailable(format: AdFormat): boolean {
    if (this.state() !== 'READY' || !this.consent.canRequestAds() || !this.entitlements.mayRequestAds()) return false;
    const config = this.config();
    if (format === 'NATIVE') return config.nativeEnabled && Boolean(config.nativeHomeUnitId || config.nativeLibraryUnitId);
    if (format === 'BANNER') {
      return Boolean(
        config.bannerDefaultUnitId.trim()
        || config.bannerHomeUnitId.trim()
        || config.bannerLibraryUnitId.trim(),
      );
    }
    if (format === 'INTERSTITIAL') return Boolean(config.interstitialUnitId.trim());
    if (format === 'REWARDED_INTERSTITIAL') return Boolean(config.rewardedInterstitialUnitId.trim());
    return Boolean(config.rewardedUnitId.trim());
  }

  override async showBanner(placement: AdPlacement): Promise<boolean> {
    if(this.bannerPending?.placement===placement)return this.bannerPending.promise;
    const previous=this.bannerPending?.promise,revision=++this.bannerRevision;
    const promise=(async()=>{if(previous)await previous;if(revision!==this.bannerRevision)return false;return this.renderBanner(placement,revision);})();
    this.bannerPending={placement,promise};
    try{return await promise;}finally{if(this.bannerPending?.promise===promise)this.bannerPending=null;}
  }
  private async renderBanner(placement:AdPlacement,revision:number):Promise<boolean>{
    if (!this.isAvailable('BANNER') || !automaticAdSurfaceSafe()) return false;
    const config = this.config();
    // Home and Library keep their own units for reporting; every other
    // browsing surface falls back to the shared one, so a single real id is
    // enough to turn banners on everywhere.
    const specific = placement === 'HOME_NATIVE'
      ? config.bannerHomeUnitId
      : placement === 'LIBRARY_NATIVE'
        ? config.bannerLibraryUnitId
        : '';
    const adId = specific.trim() || config.bannerDefaultUnitId.trim();
    if (!adId) return false;
    if (this.activeBannerPlacement === placement) return true;

    try {
      if (this.activeBannerPlacement) await AdMobPlugin.removeBanner();
      const {loadBanner}=await import('./admob-rewarded-presentation');
      if(revision!==this.bannerRevision||!this.isAvailable('BANNER')||!automaticAdSurfaceSafe())return false;
      const controller=new AbortController();this.bannerAbort=controller;
      const loaded=await loadBanner(AdMobPlugin,{
        adId,
        isTesting: config.testMode,
        adSize: 'ADAPTIVE_BANNER',
        position: 'BOTTOM_CENTER',
        margin: 0,
      },controller.signal);
      if(this.bannerAbort===controller)this.bannerAbort=null;
      if(!loaded||revision!==this.bannerRevision||!this.isAvailable('BANNER')||!automaticAdSurfaceSafe()){
        await AdMobPlugin.removeBanner();return false;
      }
      this.activeBannerPlacement = placement;
      document.documentElement.classList.add('scr-ad-banner-visible');
      return true;
    } catch {
      this.activeBannerPlacement = null;
      document.documentElement.classList.remove('scr-ad-banner-visible');
      return false;
    }
  }

  override async hideBanner(): Promise<void> {
    this.bannerRevision++;
    this.bannerAbort?.abort();this.bannerAbort=null;
    if (!this.activeBannerPlacement&&!this.bannerPending) return;
    try {
      await AdMobPlugin.removeBanner();
    } catch {
      // Navigation must never fail because an ad could not be removed.
    } finally {
      this.activeBannerPlacement = null;
      document.documentElement.classList.remove('scr-ad-banner-visible');
    }
  }

  override async loadNative(placement: AdPlacement): Promise<boolean> {
    if(!this.isAvailable('NATIVE')||!automaticAdSurfaceSafe()||!['HOME_NATIVE','LIBRARY_NATIVE'].includes(placement))return false;
    const adId=placement==='HOME_NATIVE'?this.config().nativeHomeUnitId:this.config().nativeLibraryUnitId;
    if(!adId)return false;
    const revision=++this.nativeRevision;
    try{
      await AdMobPlugin.loadNativeAd({adId,isTesting:this.config().testMode,label:uiText('Publicidad')});
      if(revision!==this.nativeRevision||!this.isAvailable('NATIVE')||!automaticAdSurfaceSafe()){await this.hideNative();return false;}
      return true;
    }catch{return false;}
  }
  override async positionNative(frame:NativeAdFrame):Promise<void>{
    try{await AdMobPlugin.positionNativeAd({...frame,visible:frame.visible&&this.isAvailable('NATIVE')&&automaticAdSurfaceSafe()});}catch{/* No native renderer on old installs. */}
  }
  override async hideNative():Promise<void>{
    this.nativeRevision++;
    try{await AdMobPlugin.removeNativeAd();}catch{/* Navigation must work with old APKs too. */}
  }

  override async showInterstitial(_placement: AdPlacement,stillEligible:()=>boolean=()=>true): Promise<boolean> {
    const path=typeof location==='undefined'?'':location.pathname;
    const allowed=()=>this.isAvailable('INTERSTITIAL')&&automaticAdSurfaceSafe()&&!criticalAdFlowActive()&&stillEligible()&&(typeof location==='undefined'?'':location.pathname)===path;
    if (!allowed()) return false;
    try {
      await AdMobPlugin.prepareInterstitial({
        adId: this.config().interstitialUnitId,
        isTesting: this.config().testMode,
      });
      if(!allowed())return false;
      const {presentInterstitial}=await import('./admob-rewarded-presentation');
      if(!allowed())return false;
      return await presentInterstitial(AdMobPlugin);
    } catch {
      return false;
    }
  }

  /**
   * Recompensado.
   *
   * Quien concede la recompensa es el servidor, al recibir el callback de
   * verificación (SSV) que Google firma. El cliente no se auto-otorga nada, ni
   * siquiera aquí, donde sería cómodo: solo pide el anuncio y luego relee sus
   * derechos.
   *
   * Se envía el identificador de cuenta porque el callback llega a un endpoint
   * público sin sesión y es la única forma de saber a quién conceder. Es un
   * UUID opaco, no contenido: ningún manuscrito, idea ni personaje sale de
   * aquí. La clave que devuelve este método sirve para correlacionar en local;
   * la idempotencia real la da el `transaction_id` que genera Google.
   */
  override async showRewarded(placement: string, target?: RewardTarget): Promise<RewardOutcome> {
    return this.rewarded(placement,target,false);
  }
  override async showRewardedInterstitial(placement:string,target?:RewardTarget):Promise<RewardOutcome>{
    return this.rewarded(placement,target,true);
  }
  private async rewarded(placement:string,target:RewardTarget|undefined,interstitial:boolean):Promise<RewardOutcome>{
    if (!this.isAvailable(interstitial?'REWARDED_INTERSTITIAL':'REWARDED')) return NO_REWARD;
    this.failure=null;

    const userId = this.session.user()?.id;
    // Sin sesión no hay a quién conceder, y un anuncio visto sin recompensa
    // posible es peor que ningún anuncio.
    if (!userId) {await this.explainFailure({status:401},'RESERVATION');return NO_REWARD;}

    let phase:'RESERVATION'|'LOAD'|'SHOW'='RESERVATION';
    try {
      const rewardKey = target ? await this.rewardSessions.begin(placement, target) : await this.rewardSessions.begin(placement);
      if (!rewardKey || this.session.user()?.id !== userId) {await this.explainFailure(null,'RESERVATION');return NO_REWARD;}
      if(!this.isAvailable(interstitial?'REWARDED_INTERSTITIAL':'REWARDED')){await this.explainFailure(null,'CONSENT');return NO_REWARD;}
      phase='LOAD';
      const options={
        adId: interstitial?this.config().rewardedInterstitialUnitId:this.config().rewardedUnitId,
        isTesting: this.config().testMode,
        ssv: { userId, customData: rewardKey },
      };
      if(interstitial)await AdMobPlugin.prepareRewardInterstitialAd(options);
      else await AdMobPlugin.prepareRewardVideoAd(options);

      phase='SHOW';
      if(!this.isAvailable(interstitial?'REWARDED_INTERSTITIAL':'REWARDED')||this.session.user()?.id!==userId)return NO_REWARD;
      const presentation=await import('./admob-rewarded-presentation');
      if(!this.isAvailable(interstitial?'REWARDED_INTERSTITIAL':'REWARDED')||this.session.user()?.id!==userId)return NO_REWARD;
      const item = interstitial?await presentation.presentRewardedInterstitial(AdMobPlugin):await presentation.presentRewarded(AdMobPlugin);

      // Sin premio no hubo visionado completo. Se rechaza en lugar de
      // conceder por si acaso.
      const earned = Number.isFinite(item?.amount) && (item.amount??0) > 0 && this.session.user()?.id===userId;
      if(!earned)await this.explainFailure(null,'SHOW');
      return earned ? { earned: true, rewardKey } : NO_REWARD;
    } catch (error) {
      await this.explainFailure(error,phase);
      return NO_REWARD;
    }
  }

  /** Permite inyectar los identificadores públicos desde el entorno activo. */
  configure(overrides: Partial<AdMobEnvironmentConfig>): void {
    this.config.set(resolveAdsConfig(environment.production?overrides:{...overrides,mode:'TEST'}, environment.production));
  }
}
