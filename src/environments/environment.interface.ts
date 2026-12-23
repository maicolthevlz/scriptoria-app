export type AdMobMode = 'TEST' | 'PRODUCTION';

/**
 * Identificadores públicos que utiliza el cliente de anuncios.
 *
 * El App ID también se declara como recurso Android, porque el SDK nativo lo
 * lee desde el manifiesto antes de que Angular pueda arrancar. Los unit IDs no
 * son secretos; aun así, se mantienen por entorno para que una build de
 * producción no pueda usar los anuncios de prueba por accidente.
 */
export interface AdMobEnvironmentConfig {
  readonly mode?: AdMobMode;
  readonly appId?: string;
  readonly bannerHomeUnitId?: string;
  readonly bannerLibraryUnitId?: string;
  /**
   * Banner unit used by every browsing surface other than Home and Library.
   *
   * One real id here switches banners on across the vault, statistics,
   * achievements, ideas, search and archive. Home and Library keep their own
   * ids so the two main screens stay separable in AdMob reporting.
   */
  readonly bannerDefaultUnitId?: string;
  /** Local NativeAdView extension; enable in release only after native QA. */
  readonly nativeEnabled?: boolean;
  readonly nativeHomeUnitId?: string;
  readonly nativeLibraryUnitId?: string;
  readonly interstitialUnitId?: string;
  readonly rewardedUnitId?: string;
  readonly rewardedInterstitialUnitId?: string;
  /** Release gate: requires native presentation and signed SSV QA. */
  readonly rewardedInterstitialEnabled?: boolean;
  /** Official UMP debug options; ignored unconditionally in production. */
  readonly consentDebug?: {readonly geography:'EEA'|'NOT_EEA';readonly testDeviceIds:readonly string[]};
  /** IDs de dispositivos de prueba de AdMob; se dejan vacíos por defecto. */
  readonly testDeviceIds?: readonly string[];
}

/**
 * Identificador público de la aplicación en OneSignal.
 *
 * No es una clave secreta. Se mantiene por entorno para que el cliente nativo
 * permanezca apagado hasta que se configure una aplicación real de OneSignal.
 */
/**
 * Identificadores públicos de Adapty.
 *
 * La clave SDK está pensada para viajar en la aplicación, igual que la anon
 * key de Supabase: identifica la app, no autoriza nada. La credencial capaz
 * de alterar una suscripción vive únicamente en el servidor.
 */
export interface AdaptyEnvironmentConfig {
  readonly publicSdkKey?: string;
  readonly accessLevelId?: string;
  readonly placementId?: string;
}

export interface OneSignalEnvironmentConfig {
  readonly appId?: string;
}

/**
 * Public feature switch only. R2 account IDs and S3 credentials belong
 * exclusively to Supabase Edge Function secrets.
 */
export interface R2ImagesEnvironmentConfig {
  readonly enabled?: boolean;
}

export interface AppEnvironment {
  production: boolean;
  /** Explicit account boundary for private QA builds; never changes authorization. */
  distributionChannel?:'STAGING'|'PRODUCTION_PREVIEW';
  /**
   * Store the native package is built for. Amazon Appstore builds must not
   * offer Google Play Billing or external checkouts; entitlements already
   * granted by the server keep working. Absent means Google Play.
   */
  storeDistribution?:'GOOGLE_PLAY'|'AMAZON_APPSTORE';
  supabaseUrl: string;
  supabaseAnonKey: string;
  passwordResetRedirectUrl: string;
  /** Public hCaptcha site key only. Its secret belongs to Supabase Auth. */
  authCaptchaSiteKey?:string;
  authEmailOtpExpirySeconds?:number;
  reviewEngineUrl: string;
  /** Google Play subscription ID. Empty until Play Console is configured. */
  supporterProductId?: string;
  /** Public switch only. Never put access tokens here. Native Play builds keep this off. */
  mercadoPago?: {readonly enabled:boolean;readonly directAndroid?:boolean};
  /** Configuración pública de AdMob. Sin IDs completos, producción falla cerrada. */
  adMob?: AdMobEnvironmentConfig;
  adapty?: AdaptyEnvironmentConfig;
  /** Configuración pública del cliente nativo de notificaciones. */
  oneSignal?: OneSignalEnvironmentConfig;
  r2Images?: R2ImagesEnvironmentConfig;
}
