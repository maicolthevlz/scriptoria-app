import { AppEnvironment } from './environment.interface';

export const environment: AppEnvironment = {
  production: false,
  supabaseUrl: 'https://your-project.supabase.co',
  supabaseAnonKey: 'sb_publishable_or_anon_key',
  passwordResetRedirectUrl: 'http://localhost:4200/auth/update-password',
  reviewEngineUrl: 'http://127.0.0.1:8765',
  supporterProductId: '',
  // Identificadores públicos. La clave secreta de Adapty vive sólo en el
  // servidor; ésta identifica la app, no autoriza nada.
  adapty: { publicSdkKey: '', accessLevelId: 'supporter', placementId: 'supporter' },
  // OneSignal App ID is public; never place its REST API key here.
  oneSignal: { appId: '' },
  adMob: { mode: 'TEST' },
  // This contains no secret. Enable only after configuring the Edge Function.
  r2Images: { enabled: false },
};
