import { Injectable, Injector, inject, signal } from '@angular/core';

import { AdsPort, NO_REWARD, RewardOutcome } from './ads.port';
import { EntitlementsService } from './entitlements.service';
import { AdPlacement } from './entitlements.models';
import { PerformanceTelemetryService } from '../../core/performance-telemetry.service';
import { AdRuntimeConfigRepository } from '../../data/repositories/ad-runtime-config.repository';
import type {RewardTarget} from '../../data/repositories/reward-session.repository';
import type {NativeAdFrame} from './ads.port';
import {environment} from '../../../environments/environment';
import {SessionService} from '../../core/services';
import {
  AdRuntimePolicy,
  DEFAULT_AD_RUNTIME_POLICY,
  interstitialEligible,
  normalizeAdRuntimePolicy,
} from './ad-runtime-policy.models';

export const QUEUED_INTERSTITIAL_KEY = 'scriptoria.ads.queued-interstitial.v1';
const INTERSTITIAL_COUNT_KEY = 'scriptoria.ads.interstitial-count.v1';
const INTERSTITIAL_LAST_KEY = 'scriptoria.ads.interstitial-last.v1';

@Injectable({ providedIn: 'root' })
export class AdPolicyService {
  private readonly injector=inject(Injector);
  private remoteRules:Record<string,unknown>|null=null;
  private async fullscreen(){const manager=this.injector.get((await import('./ad-session-manager.service')).AdSessionManager);if(this.remoteRules)manager.configure(this.remoteRules);return manager;}
  private readonly ads = inject(AdsPort);
  private readonly session = inject(SessionService);
  private readonly entitlements = inject(EntitlementsService);
  private readonly telemetry = inject(PerformanceTelemetryService);
  private readonly runtimeConfig = inject(AdRuntimeConfigRepository);
  readonly policy = signal<AdRuntimePolicy>(DEFAULT_AD_RUNTIME_POLICY);
  private loading: Promise<void> | null = null;
  readonly rewardedError = signal('');
  private introPending=false;
  private premiumPending=false;

  async showBanner(placement: AdPlacement): Promise<boolean> {
    await this.initialize();
    const policy = this.policy();
    if (!this.entitlements.mayRequestAds() || !policy.enabled || !policy.bannersEnabled
      || !policy.bannerPlacements.includes(placement)) {
      await this.ads.hideBanner();
      return false;
    }
    await this.ads.initialize();
    if(!this.entitlements.mayRequestAds())return false;
    const startedAt = performance.now();
    const shown = await this.ads.showBanner(placement);
    this.recordRequest(startedAt, shown, placement === 'HOME_NATIVE' ? 'HOME' : 'LIBRARY');
    return shown;
  }

  async hideBanner(): Promise<void> {
    await this.ads.hideBanner();
  }

  async loadNative(placement:AdPlacement):Promise<boolean>{
    await this.initialize();
    if(!this.entitlements.mayRequestAds()||!this.policy().enabled||!this.policy().bannersEnabled||!this.policy().bannerPlacements.includes(placement))return false;
    await this.ads.initialize();
    return this.entitlements.mayRequestAds()?this.ads.loadNative(placement):false;
  }
  async hideNative():Promise<void>{await this.ads.hideNative();}
  async positionNative(frame:NativeAdFrame):Promise<void>{await this.ads.positionNative({...frame,visible:frame.visible&&this.entitlements.mayRequestAds()});}

  async showRewarded(placement: string,target?:RewardTarget): Promise<RewardOutcome> {
    return this.requestRewarded(placement,target,false);
  }
  /** Existing roulette payout/reservation, with a demo-only introduction in QA.
   * Production keeps its proven format until the new format passes device/SSV QA. */
  async showWheelReward():Promise<RewardOutcome>{
    return !environment.production||environment.adMob?.rewardedInterstitialEnabled===true
      ?this.showRewardedInterstitial('ROULETTE_SPIN'):this.showRewarded('ROULETTE_SPIN');
  }
  async showRewardedInterstitial(placement:string,target?:RewardTarget):Promise<RewardOutcome>{
    this.rewardedError.set('');
    if(this.introPending)return NO_REWARD;
    if(!this.entitlements.mayRequestAds()&&!this.entitlements.adsFree())await this.entitlements.refresh();
    if(this.introPending)return NO_REWARD;
    // Quien paga no ve el anuncio, pero SÍ cobra. Antes esta línea cortaba las
    // dos cosas a la vez y dejaba al suscriptor peor que al usuario gratuito:
    // el gratuito veía publicidad y cobraba; el suscriptor no veía nada y no
    // cobraba. Para quien lo sufre, pagar le había quitado algo.
    if(this.entitlements.adsFree())return this.entitlements.isSupporter()?this.claimAsPremium(placement):NO_REWARD;
    this.introPending=true;
    try{
      if(!await (await import('./rewarded-interstitial-intro')).confirmRewardedInterstitial(placement))return NO_REWARD;
      return await this.requestRewarded(placement,target,true);
    }finally{this.introPending=false;}
  }
  /**
   * La recompensa de un suscriptor, sin anuncio de por medio.
   *
   * La concesión la hace `grant_premium_reward` en el servidor, no esto: aquí
   * solo se pide y se traduce el motivo a una frase. Un cliente modificado
   * puede llamar cuanto quiera; la idempotencia por día y el cupo viven en un
   * índice único de Postgres, que no se puede parchear desde un teléfono.
   *
   * El import es dinámico porque esta ruta solo la recorre quien paga: no tiene
   * por qué pesar en el arranque de todos los demás.
   */
  private async claimAsPremium(placement:string):Promise<RewardOutcome>{
    if(this.premiumPending)return NO_REWARD;
    const actor=this.session.user()?.id;
    if(!actor||!this.session.isAuthenticated())return NO_REWARD;
    this.premiumPending=true;
    try{
      const {claimPremiumReward}=await import('../../data/supabase/supabase-premium-rewards');
      if(actor!==this.session.user()?.id||!this.entitlements.isSupporter())return NO_REWARD;
      const result=await claimPremiumReward(placement);
      if(actor!==this.session.user()?.id)return NO_REWARD;
      if(!result.granted)this.rewardedError.set(result.message);
      return result.granted&&result.rewardKey?{earned:true,rewardKey:result.rewardKey}:NO_REWARD;
    }catch{
      // Sin red o sin servidor no se inventa una concesión: se dice que no se
      // pudo, y el saldo del escritor queda intacto.
      if(actor===this.session.user()?.id)this.rewardedError.set('No se pudo reclamar tu recompensa ahora. Inténtalo de nuevo.');
      return NO_REWARD;
    }finally{this.premiumPending=false;}
  }

  private async requestRewarded(placement:string,target:RewardTarget|undefined,interstitial:boolean):Promise<RewardOutcome>{
    this.rewardedError.set('');
    await this.initialize();
    // An explicit press must await an in-flight rights check, and may retry a
    // failed startup check. Never interpret unavailable rights as Free.
    if(!this.entitlements.mayRequestAds()&&!this.entitlements.adsFree())await this.entitlements.refresh();
    if(this.entitlements.adsFree())return this.entitlements.isSupporter()?this.claimAsPremium(placement):NO_REWARD;
    const policy = this.policy();
    if (!this.entitlements.mayRequestAds() || !policy.enabled || !policy.rewardedEnabled
      || !policy.rewardedPlacements.includes(placement)) {
      this.rewardedError.set(!this.entitlements.mayRequestAds()?'No se pudo habilitar la publicidad para esta cuenta. Revisa tu sesión, conexión y beneficios sin anuncios.':'Esta recompensa publicitaria está desactivada temporalmente.');return NO_REWARD;
    }
    const startedAt = performance.now();
    const outcome = await (await this.fullscreen()).rewarded(async()=>{
      await this.ads.initialize();
      if(!this.entitlements.mayRequestAds())return NO_REWARD;
      return interstitial?this.ads.showRewardedInterstitial(placement,target):target?this.ads.showRewarded(placement,target):this.ads.showRewarded(placement);
    },NO_REWARD);
    this.recordRequest(startedAt, outcome.earned, 'MEDIA');
    if(!outcome.earned)this.rewardedError.set(this.ads.rewardedFailure()??'El anuncio no se completó o no hay uno disponible ahora.');
    return outcome;
  }

  queueInterstitial(placement: AdPlacement): void {
    if (placement !== 'SESSION_END_INTERSTITIAL') return;
    writeSession(QUEUED_INTERSTITIAL_KEY, placement);
  }

  async showQueuedInterstitial(currentUrl: string): Promise<boolean> {
    const placement = readSession(QUEUED_INTERSTITIAL_KEY) as AdPlacement | null;
    if (!placement || !safeInterstitialRoute(currentUrl)) return false;
    removeSession(QUEUED_INTERSTITIAL_KEY);
    await this.initialize();
    if (!this.entitlements.mayRequestAds()) return false;

    const count = Number(readSession(INTERSTITIAL_COUNT_KEY) ?? 0);
    const last = Number(readLocal(INTERSTITIAL_LAST_KEY));
    const lastShownAt = Number.isFinite(last) && last > 0 ? last : null;
    if (!interstitialEligible(this.policy(), placement, count, lastShownAt)) return false;

    await this.ads.initialize();
    const startedAt = performance.now();
    const shown = await (await this.fullscreen()).automatic(()=>this.entitlements.mayRequestAds()
      ?this.ads.showInterstitial(placement,()=>this.entitlements.mayRequestAds()):Promise.resolve(false));
    this.recordRequest(startedAt, shown, 'OTHER');
    if (shown) {
      writeSession(INTERSTITIAL_COUNT_KEY, String(count + 1));
      writeLocal(INTERSTITIAL_LAST_KEY, String(Date.now()));
      void import('../../data/supabase/contextual-rewards.repository').then(({recordMonetizationEvent})=>recordMonetizationEvent('interstitial_shown',placement)).catch(()=>{});
    }
    return shown;
  }

  private initialize(): Promise<void> {
    this.loading ??= this.load();
    return this.loading;
  }

  private async load(): Promise<void> {
    try {
      const data = await this.runtimeConfig.load();
      if (data) {this.policy.set(normalizeAdRuntimePolicy(data));this.remoteRules=data;}
    } catch {
      // The checked-in conservative policy remains active offline or before migration deployment.
      // Retry on the next explicit request rather than caching this failure forever.
      this.loading=null;
    }
  }

  private recordRequest(
    startedAt: number,
    shown: boolean,
    context: 'HOME' | 'LIBRARY' | 'MEDIA' | 'OTHER',
  ): void {
    this.telemetry.record({
      metric: 'AD_REQUEST',
      context,
      durationMs: performance.now() - startedAt,
      numericValue: shown ? 1 : 0,
    });
  }
}

function safeInterstitialRoute(url: string): boolean {
  const path = url.split(/[?#]/u, 1)[0];
  if (/\/(auth|onboarding|documents|export)(\/|$)/u.test(path)) return false;
  return path === '/home' || path === '/projects' || path.startsWith('/projects/')
    || path.startsWith('/statistics') || path.startsWith('/streaks');
}

function readSession(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function writeSession(key: string, value: string): void {
  try { sessionStorage.setItem(key, value); } catch { /* unavailable */ }
}
function removeSession(key: string): void {
  try { sessionStorage.removeItem(key); } catch { /* unavailable */ }
}
function readLocal(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeLocal(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* unavailable */ }
}
