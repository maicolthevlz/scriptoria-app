import { Injectable, signal } from '@angular/core';
import { AuthService, SessionService, supabase } from './services';
import { authCallbackUrl, AUTH_SEND_COOLDOWN_SECONDS } from '../domains/auth/auth-policy';
import {createClient,SupabaseClient} from '@supabase/supabase-js';
import {environment} from '../../environments/environment';

export interface SecurityOverview {
  emailVerified:boolean;mfaRequired:boolean;sessionAuthorized:boolean;
  sessions:{id:string;created_at:string;updated_at:string;device:string|null;current:boolean}[];
  activity:{created_at:string;action:string}[];
}
@Injectable({providedIn:'root'})
export class AuthSecurityService {
  readonly overview=signal<SecurityOverview|null>(null);
  readonly sendAvailableAt=signal(0);
  private verifiedUser:string|null=null;
  private verifiedSession:string|null=null;
  private verifiedUntil=0;
  private pendingFirstFactor:string|null=null;
  private pendingUntil=0;
  private pendingAuth:SupabaseClient|null=null;
  constructor(readonly sessions:SessionService,private readonly auth:AuthService) {
    sessions.onUserChange(user=>{if(user?.id!==this.verifiedUser){this.clearVerification();this.overview.set(null);}});
  }
  private clearVerification(){this.verifiedUser=null;this.verifiedSession=null;this.verifiedUntil=0;this.pendingFirstFactor=null;this.pendingUntil=0;}
  private markVerified(){this.verifiedUser=this.sessions.user()?.id??null;this.verifiedSession=this.sessions.session()?.access_token??null;this.verifiedUntil=Date.now()+5*60_000;}
  private requireVerified(){if(!this.verifiedUser||this.sessions.user()?.id!==this.verifiedUser||this.sessions.session()?.access_token!==this.verifiedSession||Date.now()>=this.verifiedUntil)throw new Error('Confirma de nuevo tu identidad para continuar.');}
  hasRecentVerification():boolean{return !!this.verifiedUser&&this.sessions.user()?.id===this.verifiedUser&&this.sessions.session()?.access_token===this.verifiedSession&&Date.now()<this.verifiedUntil;}
  assertRecentVerification():void{this.requireVerified();}
  async loadOverview():Promise<void>{const owner=this.sessions.user()?.id;const {data,error}=await supabase.rpc('get_my_security_overview');if(error)throw error;if(owner===this.sessions.user()?.id)this.overview.set(data as SecurityOverview);}
  async validateCallback():Promise<void>{await this.sessions.restore();const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw error??new Error('Invalid callback');}
  async resendConfirmation(email:string,captchaToken?:string):Promise<void>{
    if(Date.now()<this.sendAvailableAt())throw new Error('Espera antes de solicitar otro mensaje.');this.sendAvailableAt.set(Date.now()+60_000);
    const {error}=await supabase.auth.resend({type:'signup',email:email.trim(),options:{emailRedirectTo:authCallbackUrl(),captchaToken}});if(error)throw error;
  }
  async discardPendingReauthentication():Promise<void>{const client=this.pendingAuth;this.pendingAuth=null;this.pendingFirstFactor=null;if(client){await client.auth.signOut({scope:'local'}).catch(()=>{});await client.auth.stopAutoRefresh();}}
  async signInGoogle():Promise<void>{const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:authCallbackUrl(),queryParams:{prompt:'select_account'}}});if(error)throw error;}
  async sendEmailCode(email:string,captchaToken?:string):Promise<void>{
    if(Date.now()<this.sendAvailableAt())throw new Error('Espera antes de solicitar otro código.');
    this.sendAvailableAt.set(Date.now()+AUTH_SEND_COOLDOWN_SECONDS*1000);
    const {error}=await supabase.auth.signInWithOtp({email:email.trim(),options:{shouldCreateUser:false,emailRedirectTo:authCallbackUrl(),captchaToken}});
    // Do not reveal whether the email exists. Server rate limits/CAPTCHA still
    // govern calls; this cooldown is only UX, never the security boundary.
    if(error&&error.code!=='user_not_found'&&error.code!=='signup_disabled')throw error;
  }
  async verifyEmailCode(email:string,token:string,reauth=false):Promise<void>{
    const owner=reauth?this.sessions.user()?.id:null;
    if(reauth&&!owner)throw new Error('Inicia sesión antes de confirmar tu identidad.');
    if(reauth)await this.discardPendingReauthentication();
    const client=reauth?createClient(environment.supabaseUrl,environment.supabaseAnonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}):supabase;
    const {data,error}=await client.auth.verifyOtp({email:email.trim(),token,type:'email'});
    if(error){if(reauth)await client.auth.stopAutoRefresh();throw error;}
    if(owner&&data.user?.id!==owner){try{await client.auth.signOut({scope:'local'});}finally{await client.auth.stopAutoRefresh();}throw new Error('La identidad cambió. Vuelve a iniciar sesión.');}
    if(reauth){this.pendingFirstFactor=data.user?.id??null;this.pendingUntil=Date.now()+5*60_000;this.pendingAuth=client;}
    else this.sessions.session.set(data.session);
  }
  /** Native verification types select the flow. Supabase may share the
   * underlying passwordless/recovery token; they are not separate authorities. */
  async verifySignupCode(email:string,token:string):Promise<void>{
    if(!/^\d{6}$/u.test(token))throw new Error('Introduce los seis dígitos del código.');
    const {data,error}=await supabase.auth.verifyOtp({email:email.trim(),token,type:'signup'});
    if(error)throw error;
    if(!data.session||!data.user)throw new Error('No se pudo confirmar el acceso.');
    this.sessions.session.set(data.session);
  }
  async verifyRecoveryCode(email:string,token:string):Promise<void>{
    if(!/^\d{6}$/u.test(token))throw new Error('Introduce los seis dígitos del código.');
    const {data,error}=await supabase.auth.verifyOtp({email:email.trim(),token,type:'recovery'});
    if(error)throw error;
    if(!data.session||!data.user)throw new Error('No se pudo confirmar la recuperación.');
    // Auth emits PASSWORD_RECOVERY before resolving verifyOtp. Preserve that
    // native event/marker; never set recoveryMode on an unverified client flag.
    this.sessions.session.set(data.session);
    if(!this.sessions.recoveryMode())throw new Error('No se pudo confirmar la recuperación.');
  }
  async factors(){const {data,error}=await supabase.auth.mfa.listFactors();if(error)throw error;return data.totp;}
  async verifyMfa(factorId:string,code:string):Promise<void>{const {data,error}=await supabase.auth.mfa.challengeAndVerify({factorId,code});if(error)throw error;this.sessions.session.set({...this.sessions.session()!,access_token:data.access_token,refresh_token:data.refresh_token,expires_in:data.expires_in,token_type:data.token_type,user:data.user});}
  async reauthenticate(password:string,totpCode:string):Promise<void>{
    this.clearVerification();const owner=this.sessions.user()?.id;
    if(password)await this.auth.reauthenticateWithPassword(password,totpCode);
    else throw new Error('Confirma tu contraseña o usa el código enviado a tu correo.');
    if(this.sessions.user()?.id!==owner)throw new Error('La identidad cambió.');
    this.markVerified();
  }
  async completeReauthentication(totpCode:string):Promise<void>{
    if(!this.pendingFirstFactor||this.pendingFirstFactor!==this.sessions.user()?.id||Date.now()>=this.pendingUntil)throw new Error('Confirma primero tu contraseña o el código del correo.');
    const client=this.pendingAuth;if(!client)throw new Error('Confirma primero tu correo.');
    const {data:factors,error}=await client.auth.mfa.listFactors();if(error)throw error;
    if(factors.totp.length){if(!totpCode)throw new Error('Introduce también el código del autenticador.');const result=await client.auth.mfa.challengeAndVerify({factorId:factors.totp[0]!.id,code:totpCode});if(result.error)throw result.error;}
    const {data}=await client.auth.getSession();if(!data.session||this.sessions.user()?.id!==this.pendingFirstFactor)throw new Error('La identidad cambió.');
    this.pendingAuth=null;
    const result=await supabase.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});if(result.error)throw result.error;
    this.sessions.session.set(result.data.session);await client.auth.stopAutoRefresh();
    this.markVerified();this.pendingFirstFactor=null;
  }
  async enrollTotp(){this.requireVerified();const factors=await supabase.auth.mfa.listFactors();if(factors.error)throw factors.error;for(const factor of factors.data.all){if(factor.status==='unverified'&&factor.factor_type==='totp'&&factor.friendly_name==='Scriptoria'){const removed=await supabase.auth.mfa.unenroll({factorId:factor.id});if(removed.error)throw removed.error;}}const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:'Scriptoria',issuer:'Scriptoria'});if(error)throw error;return data;}
  async removeFactor(factorId:string):Promise<void>{this.requireVerified();const {error}=await supabase.auth.mfa.unenroll({factorId});if(error)throw error;await supabase.auth.refreshSession();this.clearVerification();}
  async discardPendingFactor(factorId:string):Promise<void>{const {data,error}=await supabase.auth.mfa.listFactors();if(error)throw error;if(!data.all.some(f=>f.id===factorId&&f.status==='unverified'))return;const result=await supabase.auth.mfa.unenroll({factorId});if(result.error)throw result.error;}
  async changeEmail(email:string):Promise<void>{this.requireVerified();const {error}=await supabase.auth.updateUser({email:email.trim()},{emailRedirectTo:authCallbackUrl()});if(error)throw error;this.clearVerification();}
  async changePassword(password:string,nonce?:string):Promise<void>{this.requireVerified();const {error}=await supabase.auth.updateUser({password,...(nonce?{nonce}:{})});if(error)throw error;this.clearVerification();}
  async requestPasswordNonce():Promise<void>{this.requireVerified();const {error}=await supabase.auth.reauthenticate();if(error)throw error;}
  async logoutGlobal():Promise<void>{await this.auth.signOut('global');this.overview.set(null);this.clearVerification();}
}
