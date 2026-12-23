import { AppEnvironment } from './environment.interface';

/**
 * Public production identifiers. Supabase's publishable key is intentionally
 * safe to ship in the client; authorization remains enforced by RLS.
 */
export const environment: AppEnvironment = {
  production: true,
  supabaseUrl: 'https://YOUR_PROJECT.supabase.co',
  supabaseAnonKey: 'YOUR_PUBLIC_ANON_KEY',
  passwordResetRedirectUrl: 'https://scriptoria-app.pages.dev/auth/update-password',
  reviewEngineUrl: 'http://127.0.0.1:8765',
  // Missing formats stay disabled; production never falls back to demo IDs.
  // Canonical public IDs confirmed by the publisher on 2026-10-25.
  // This object also supplies the native Android manifest/build gate.
  adMob: {
    mode: 'PRODUCTION',
    nativeEnabled: false,
    rewardedInterstitialEnabled: false,
    appId: 'ca-app-pub-0000000000000000~7494262389',
    bannerDefaultUnitId: 'ca-app-pub-0000000000000000/8646854111',
    bannerHomeUnitId: 'ca-app-pub-0000000000000000/8646854111',
    bannerLibraryUnitId: 'ca-app-pub-0000000000000000/8646854111',
    nativeHomeUnitId: 'ca-app-pub-0000000000000000/4732367676',
    nativeLibraryUnitId: 'ca-app-pub-0000000000000000/4732367676',
    interstitialUnitId: 'ca-app-pub-0000000000000000/2289415042',
    rewardedUnitId: 'ca-app-pub-0000000000000000/9141678137',
    rewardedInterstitialUnitId: 'ca-app-pub-0000000000000000/3697797961',
  },
  // Public application identifier (not an API key). FCM credentials and the
  // OneSignal REST key remain server/dashboard-only.
  oneSignal: { appId: '' },
  // Buckets privados + CORS + Edge Functions verificados el 14-08-2026.
  r2Images: { enabled: true },
};
