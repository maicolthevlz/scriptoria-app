import { Injectable } from '@angular/core';
import { AdMobEnvironmentConfig } from '../../../environments/environment.interface';
import { AdPlacement } from './entitlements.models';
import type {RewardTarget} from '../../data/repositories/reward-session.repository';

/* ═══════════════════════════════════════════════════════════════════
   ADS PORT

   Scriptoria → AdsPort → mediación → varias fuentes de demanda.

   La subasta la resuelve la mediación (AdMob Mediation con AppLovin como
   bidder). Aquí NO se construye ninguna puja: este puerto solo pide, informa
   y se aparta. Cambiar de proveedor debe ser escribir otro adaptador.

   Web devuelve siempre «sin relleno»: no se cargan SDK móviles en el
   navegador. La aplicación tiene que funcionar igual con el puerto caído,
   así que ningún método lanza.
   ═══════════════════════════════════════════════════════════════════ */

export type AdFormat = 'BANNER' | 'NATIVE' | 'REWARDED' | 'INTERSTITIAL' | 'REWARDED_INTERSTITIAL';

export interface RewardOutcome {
  /** Solo `true` si el usuario vio el anuncio entero. */
  readonly earned: boolean;
  /**
   * Reserva del servidor enviada a Google como customData. No concede nada:
   * el servidor liquida la firma SSV y transaction_id una sola vez.
   */
  readonly rewardKey: string | null;
}

export const NO_REWARD: RewardOutcome = { earned: false, rewardKey: null };

export abstract class AdsPort {
  /** Safe, bounded explanation for the latest explicit rewarded request. */
  rewardedFailure(): string | null { return null; }
  /** Debe llamarse DESPUÉS del consentimiento, nunca antes. */
  abstract initialize(): Promise<void>;
  abstract isAvailable(format: AdFormat): boolean;
  /** Banner adaptativo nativo. Android lo fija fuera del WebView. */
  abstract showBanner(placement: AdPlacement): Promise<boolean>;
  abstract hideBanner(): Promise<void>;
  /** Devuelve false si no hubo relleno; el llamante muestra su alternativa. */
  abstract loadNative(placement: AdPlacement): Promise<boolean>;
  abstract showInterstitial(placement: AdPlacement, stillEligible?: () => boolean): Promise<boolean>;
  async hideNative(): Promise<void> {}
  async positionNative(_frame: NativeAdFrame): Promise<void> {}
  /** Nunca resuelve `earned: true` sin visionado completo. */
  abstract showRewarded(placement: string, target?: RewardTarget): Promise<RewardOutcome>;
  /** Only after an explicit introduction accepted by the user. */
  async showRewardedInterstitial(_placement:string,_target?:RewardTarget):Promise<RewardOutcome>{return NO_REWARD;}
}

/**
 * Adaptador web y suplente por defecto.
 *
 * También es el comportamiento correcto cuando el SDK falla al inicializar en
 * Android: sin relleno, sin recompensa, sin excepciones. Escribir nunca puede
 * depender de que un proveedor publicitario responda.
 */
@Injectable({ providedIn: 'root' })
export class NoopAdsPort extends AdsPort {
  override async initialize(): Promise<void> {}
  override isAvailable(): boolean { return false; }
  override async showBanner(): Promise<boolean> { return false; }
  override async hideBanner(): Promise<void> {}
  override async loadNative(): Promise<boolean> { return false; }
  override async showInterstitial(): Promise<boolean> { return false; }
  override async showRewarded(): Promise<RewardOutcome> { return NO_REWARD; }
}

/** Public unit IDs stay in the existing environment. No extra mediation SDK
 * is installed or required. Native Advanced extends the same Android plugin. */

export interface AdsConfig {
  readonly nativeEnabled: boolean;
  /** Si es false, ningún método del adaptador llega al SDK. */
  readonly enabled: boolean;
  readonly appId: string;
  readonly bannerHomeUnitId: string;
  readonly bannerLibraryUnitId: string;
  /** Used by every browsing surface without a dedicated unit. */
  readonly bannerDefaultUnitId: string;
  readonly nativeHomeUnitId: string;
  readonly nativeLibraryUnitId: string;
  readonly interstitialUnitId: string;
  readonly rewardedUnitId: string;
  readonly rewardedInterstitialUnitId: string;
  readonly testMode: boolean;
  readonly testDeviceIds: readonly string[];
}

/** Identificadores de prueba públicos de Google. No son credenciales. */
export const TEST_ADS_CONFIG: AdsConfig = {
  nativeEnabled: true,
  enabled: true,
  appId: 'ca-app-pub-3940256099942544~3347511713',
  bannerHomeUnitId: 'ca-app-pub-3940256099942544/6300978111',
  bannerLibraryUnitId: 'ca-app-pub-3940256099942544/6300978111',
  bannerDefaultUnitId: 'ca-app-pub-3940256099942544/6300978111',
  nativeHomeUnitId: 'ca-app-pub-3940256099942544/2247696110',
  nativeLibraryUnitId: 'ca-app-pub-3940256099942544/2247696110',
  interstitialUnitId: 'ca-app-pub-3940256099942544/1033173712',
  rewardedUnitId: 'ca-app-pub-3940256099942544/5224354917',
  rewardedInterstitialUnitId: 'ca-app-pub-3940256099942544/5354046379',
  testMode: true,
  testDeviceIds: [],
};

/** Producción incompleta: no se hacen peticiones ni se muestra un hueco vacío. */
export const DISABLED_ADS_CONFIG: AdsConfig = {
  ...TEST_ADS_CONFIG,
  enabled: false,
  nativeEnabled: false,
  appId: '',
  bannerHomeUnitId: '',
  bannerLibraryUnitId: '',
  bannerDefaultUnitId: '',
  nativeHomeUnitId: '',
  nativeLibraryUnitId: '',
  interstitialUnitId: '',
  rewardedUnitId: '',
  rewardedInterstitialUnitId: '',
  testMode: false,
};

/**
 * Desarrollo usa siempre los IDs públicos de prueba. Producción solo se activa
 * con App ID y los IDs de formatos conectados. NativeAdView and rewarded
 * interstitial rollout remain explicit, independently reviewable release flags.
 */
export function resolveAdsConfig(
  overrides: Partial<AdMobEnvironmentConfig> = {},
  productionBuild = false,
): AdsConfig {
  // An absent/accidentally copied TEST config must not make a release request
  // demo ads. QA builds use their existing, explicitly non-production environment.
  if (productionBuild && overrides.mode !== 'PRODUCTION') return DISABLED_ADS_CONFIG;
  if (overrides.mode !== 'PRODUCTION') {
    return {
      ...TEST_ADS_CONFIG,
      testDeviceIds: [...(overrides.testDeviceIds ?? [])],
    };
  }

  // La completitud se mide sobre lo que llega del entorno, NO sobre el
  // resultado de mezclarlo con `TEST_ADS_CONFIG`. Si se comprobara después de
  // la mezcla, los IDs públicos de prueba de Google la satisfarían siempre y
  // una build de producción sin configurar acabaría sirviendo unidades de
  // prueba a usuarios reales.
  const appId = overrides.appId?.trim() ?? '';
  const publisher = /^ca-app-pub-(\d{16})~\d{10}$/u.exec(appId)?.[1];
  if (!publisher || publisher === '3940256099942544') return DISABLED_ADS_CONFIG;
  const units = {
    bannerHomeUnitId: overrides.bannerHomeUnitId?.trim() ?? '',
    bannerLibraryUnitId: overrides.bannerLibraryUnitId?.trim() ?? '',
    bannerDefaultUnitId: overrides.bannerDefaultUnitId?.trim() ?? '',
    nativeHomeUnitId: overrides.nativeHomeUnitId?.trim() ?? '',
    nativeLibraryUnitId: overrides.nativeLibraryUnitId?.trim() ?? '',
    interstitialUnitId: overrides.interstitialUnitId?.trim() ?? '',
    rewardedUnitId: overrides.rewardedUnitId?.trim() ?? '',
    rewardedInterstitialUnitId: overrides.rewardedInterstitialUnitId?.trim() ?? '',
  };
  // Keep the current publisher/units, never manufacture units for missing
  // formats, and reject demo IDs or units belonging to another account.
  const unitPattern = new RegExp(`^ca-app-pub-${publisher}/\\d{10}$`, 'u');
  if (Object.values(units).some(unit => unit !== '' && !unitPattern.test(unit))) return DISABLED_ADS_CONFIG;
  const someFormatConfigured = [units.bannerHomeUnitId, units.bannerLibraryUnitId,
    units.bannerDefaultUnitId, units.interstitialUnitId, units.rewardedUnitId,units.rewardedInterstitialUnitId,
    ...(overrides.nativeEnabled?[units.nativeHomeUnitId,units.nativeLibraryUnitId]:[])].some(Boolean);
  if (!someFormatConfigured) return DISABLED_ADS_CONFIG;

  return {
    ...DISABLED_ADS_CONFIG,
    ...units,
    nativeEnabled: overrides.nativeEnabled === true,
    appId,
    enabled: true,
    testMode: false,
    testDeviceIds: [...(overrides.testDeviceIds ?? [])],
  };
}

/** CSS viewport coordinates, not manuscript content or ad assets. */
export interface NativeAdFrame {
  readonly x: number; readonly y: number; readonly width: number; readonly height: number;
  readonly viewportWidth: number; readonly viewportHeight: number; readonly visible: boolean;
}
