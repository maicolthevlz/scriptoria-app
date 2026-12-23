import { AppEnvironment } from './environment.interface';

export const environment: AppEnvironment = {
  production: false,
  supabaseUrl: 'https://YOUR_PROJECT.supabase.co',
  supabaseAnonKey: 'YOUR_PUBLIC_ANON_KEY',
  passwordResetRedirectUrl: 'http://localhost:4200/auth/update-password',
  reviewEngineUrl: 'http://127.0.0.1:8765',
  // Identificadores públicos. La clave secreta de Adapty vive sólo en el
  // servidor; ésta identifica la app, no autoriza nada.
  adapty: { publicSdkKey: '', accessLevelId: 'supporter', placementId: 'supporter' },
  adMob: { mode: 'TEST' },
  // Contains no secret. Enable after both R2 bucket and Edge secrets exist.
  r2Images: { enabled: false },
};
