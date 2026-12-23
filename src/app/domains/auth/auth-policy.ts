import type { Session } from '@supabase/supabase-js';

export const AUTH_CODE_LENGTH = 6;
export const AUTH_SEND_COOLDOWN_SECONDS = 60;
/** UI guidance only; Supabase owns expiry and server-side rate limits. */
export const AUTH_EMAIL_CODE_EXPIRY_SECONDS = 3600;
export function normalizeAuthCode(value:string):string { return value.replace(/\D/g,'').slice(0,AUTH_CODE_LENGTH); }
export function safeAuthError(error:unknown):string {
  const e=error as {status?:number;code?:string};
  if(e?.status===429||e?.code==='over_email_send_rate_limit')return 'Espera un momento antes de volver a intentarlo.';
  if(e?.code==='captcha_failed')return 'Completa de nuevo la verificación de seguridad.';
  if(e?.code==='otp_expired')return 'El código no es válido o ha expirado. Solicita otro.';
  return 'No pudimos completar el acceso. Revisa tus datos y vuelve a intentarlo.';
}
export function sessionNeedsMfa(session:Session|null):boolean {
  if(!session?.user.factors?.some(f=>f.status==='verified'))return false;
  try {return JSON.parse(atob(session.access_token.split('.')[1]!.replace(/-/g,'+').replace(/_/g,'/'))).aal!=='aal2';}
  catch{return true;}
}
export function authCallbackUrl():string {return new URL('/auth/callback',location.origin).href;}
