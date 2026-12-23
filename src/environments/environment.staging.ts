import type {AppEnvironment} from './environment.interface';

/** Staging public client configuration. Never import production integrations. */
export const environment:AppEnvironment={
  production:false,
  distributionChannel:'STAGING',
  supabaseUrl:'https://YOUR_PROJECT.supabase.co',
  supabaseAnonKey:"YOUR_PUBLIC_ANON_KEY",
  passwordResetRedirectUrl:'http://localhost:4200/auth/update-password',
  reviewEngineUrl:'',
  adMob:{mode:'TEST'},
  adapty:{publicSdkKey:'',accessLevelId:'supporter',placementId:'supporter'},
  oneSignal:{appId:''},
  r2Images:{enabled:false},
};
