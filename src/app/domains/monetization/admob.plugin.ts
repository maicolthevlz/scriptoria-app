import { Capacitor, registerPlugin } from '@capacitor/core';
import type {NativeAdFrame} from './ads.port';

/* ═══════════════════════════════════════════════════════════════════
   PUENTE NATIVO DE ADMOB

   Se declara aquí la superficie MÍNIMA del plugin que Scriptoria usa, en vez
   de importar sus tipos. Dos razones:

     · No añade ninguna dependencia al proyecto. `registerPlugin` y
       `isPluginAvailable` vienen en `@capacitor/core`, que ya estaba.
     · La aplicación compila y arranca igual con el plugin sin instalar. Sin
       él, `available()` es false y todo el camino publicitario queda inerte:
       el escritor ve la experiencia gratuita sin anuncios, no un error.

   Cuando se instale el plugin nativo, esto se conecta solo: Capacitor resuelve
   el nombre contra la implementación registrada en Android.
   ═══════════════════════════════════════════════════════════════════ */

/** Nombre con el que `@capacitor-community/admob` se registra en Capacitor. */
const ADMOB_PLUGIN = 'AdMob';

export interface AdMobConsentInfo {
  status?: string | number | null;
  isConsentFormAvailable?: boolean | null;
  canRequestAds?: boolean | null;
  privacyOptionsRequirementStatus?: string | null;
}

export interface AdMobRewardItem {
  type?: string;
  amount?: number;
}

/** Solo los métodos que se llaman de verdad. */
export interface AdMobBridge {
  addListener?(eventName: 'bannerAdImpression'|'bannerAdLoaded'|'bannerAdFailedToLoad'|'interstitialAdDismissed'|'interstitialAdFailedToShow'|'onRewardedVideoAdDismissed'|'onRewardedVideoAdFailedToShow'|'onRewardedVideoAdReward'|'onRewardedInterstitialAdDismissed'|'onRewardedInterstitialAdFailedToShow'|'onRewardedInterstitialAdReward', listener: (event?: AdMobRewardItem) => void): Promise<{remove():Promise<void>}>;
  initialize(options: { initializeForTesting?: boolean; testingDevices?: string[] }): Promise<void>;

  requestConsentInfo(options?: Record<string, unknown>): Promise<AdMobConsentInfo>;
  showConsentForm(): Promise<AdMobConsentInfo>;
  showPrivacyOptionsForm?(): Promise<void>;

  showBanner(options: {
    adId: string;
    isTesting?: boolean;
    adSize?: 'ADAPTIVE_BANNER';
    position?: 'BOTTOM_CENTER';
    margin?: number;
  }): Promise<void>;
  hideBanner(): Promise<void>;
  removeBanner(): Promise<void>;

  prepareInterstitial(options: { adId: string; isTesting?: boolean }): Promise<unknown>;
  showInterstitial(): Promise<unknown>;
  /** Scriptoria's versioned extension of this same plugin/Google SDK. */
  loadNativeAd(options: {adId: string; isTesting: boolean; label: string}): Promise<void>;
  positionNativeAd(frame: NativeAdFrame): Promise<void>;
  removeNativeAd(): Promise<void>;

  prepareRewardVideoAd(options: { adId: string; isTesting?: boolean; ssv?: Record<string, unknown> }): Promise<unknown>;
  showRewardVideoAd(): Promise<AdMobRewardItem>;
  prepareRewardInterstitialAd(options:{adId:string;isTesting?:boolean;ssv?:Record<string,unknown>}):Promise<unknown>;
  showRewardInterstitialAd():Promise<AdMobRewardItem>;
}

export const AdMobPlugin = registerPlugin<AdMobBridge>(ADMOB_PLUGIN);

/**
 * Si el plugin está realmente implementado en esta plataforma.
 *
 * `registerPlugin` siempre devuelve un proxy, incluso cuando no hay nada
 * detrás; preguntarle a Capacitor es la única forma de saberlo sin provocar
 * un error a propósito.
 */
export function adMobAvailable(): boolean {
  return Capacitor.isPluginAvailable(ADMOB_PLUGIN) && Capacitor.isNativePlatform();
}
