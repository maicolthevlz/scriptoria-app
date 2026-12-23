import '@angular/compiler';
import {signal} from '@angular/core';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import type {Session} from '@supabase/supabase-js';
import {AuthSecurityService} from '../../core/auth-security.service';
import {supabase,SessionService,AuthService} from '../../core/services';
function session(id='a',aal='aal1'):Session{return {access_token:'header.'+btoa(JSON.stringify({aal}))+'.sig',refresh_token:'fixture',expires_in:3600,token_type:'bearer',user:{id,email:'fixture@example.invalid',aud:'authenticated',created_at:'',app_metadata:{},user_metadata:{}}};}
function setup(){const state=signal<Session|null>(session());const sessions={session:state,user:()=>state()?.user??null,mfaRequired:()=>false,onUserChange:()=>()=>{}};const auth={reauthenticateWithPassword:vi.fn(async()=>{}),signOut:vi.fn(async()=>state.set(null))};return {service:new AuthSecurityService(sessions as unknown as SessionService,auth as unknown as AuthService),sessions,auth};}
describe('production Auth uses Supabase, not application-generated tokens',()=>{
 beforeEach(()=>{vi.useFakeTimers();vi.spyOn(supabase.auth.mfa,'listFactors').mockResolvedValue({data:{all:[],totp:[],phone:[],webauthn:[],recovery_code:[]},error:null});});afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
 it('sends OTP for existing identities only, passes CAPTCHA and enforces cooldown',async()=>{
  const send=vi.spyOn(supabase.auth,'signInWithOtp').mockResolvedValue({data:{user:null,session:null},error:null});const {service}=setup();vi.stubGlobal('location',{origin:'https://scriptoria-app.pages.dev'});
  try{await service.sendEmailCode(' fixture@example.invalid ','captcha');expect(send).toHaveBeenCalledWith({email:'fixture@example.invalid',options:{shouldCreateUser:false,emailRedirectTo:'https://scriptoria-app.pages.dev/auth/callback',captchaToken:'captcha'}});await expect(service.sendEmailCode('fixture@example.invalid')).rejects.toThrow();expect(send).toHaveBeenCalledOnce();vi.advanceTimersByTime(60000);await service.sendEmailCode('fixture@example.invalid');expect(send).toHaveBeenCalledTimes(2);}finally{vi.unstubAllGlobals();}
 });
 it('does not expose whether an email exists',async()=>{vi.stubGlobal('location',{origin:'https://scriptoria-app.pages.dev'});try{vi.spyOn(supabase.auth,'signInWithOtp').mockResolvedValue({data:{user:null,session:null},error:{code:'user_not_found'} as never});await expect(setup().service.sendEmailCode('missing@example.invalid')).resolves.toBeUndefined();}finally{vi.unstubAllGlobals();}});
 it('does not silently swallow actual provider/rate-limit failures',async()=>{vi.stubGlobal('location',{origin:'https://scriptoria-app.pages.dev'});try{vi.spyOn(supabase.auth,'signInWithOtp').mockResolvedValue({data:{user:null,session:null},error:{status:429} as never});await expect(setup().service.sendEmailCode('fixture@example.invalid')).rejects.toMatchObject({status:429});}finally{vi.unstubAllGlobals();}});
 it('verifies an email OTP with the native Auth API',async()=>{const verify=vi.spyOn(supabase.auth,'verifyOtp').mockResolvedValue({data:{user:session().user,session:session()},error:null});const {service,sessions}=setup();await service.verifyEmailCode('fixture@example.invalid','123456');expect(verify).toHaveBeenCalledWith({email:'fixture@example.invalid',token:'123456',type:'email'});expect(sessions.user()?.id).toBe('a');});
 it('uses purpose-bound signup verification, without a second email request',async()=>{
  const verify=vi.spyOn(supabase.auth,'verifyOtp').mockResolvedValue({data:{user:session().user,session:session()},error:null});
  const {service}=setup();await service.verifySignupCode(' fixture@example.invalid ','123456');
  expect(verify).toHaveBeenCalledExactlyOnceWith({email:'fixture@example.invalid',token:'123456',type:'signup'});
 });
 it('resends the native signup confirmation with CAPTCHA and shared cooldown',async()=>{
  vi.stubGlobal('location',{origin:'https://scriptoria-app.pages.dev'});
  try{const resend=vi.spyOn(supabase.auth,'resend').mockResolvedValue({data:{user:null,session:null},error:null});
   const {service}=setup();await service.resendConfirmation(' fixture@example.invalid ','captcha');
   expect(resend).toHaveBeenCalledExactlyOnceWith({type:'signup',email:'fixture@example.invalid',options:{emailRedirectTo:'https://scriptoria-app.pages.dev/auth/callback',captchaToken:'captcha'}});
   await expect(service.resendConfirmation('fixture@example.invalid')).rejects.toThrow('Espera');expect(resend).toHaveBeenCalledOnce();
  }finally{vi.unstubAllGlobals();}
 });
 it.each(['otp_expired','over_request_rate_limit'])('keeps a rejected signup unauthenticated: %s',async code=>{
  vi.spyOn(supabase.auth,'verifyOtp').mockResolvedValue({data:{user:null,session:null},error:{code} as never});
  const {service,sessions}=setup();sessions.session.set(null);
  await expect(service.verifySignupCode('fixture@example.invalid','123456')).rejects.toMatchObject({code});expect(sessions.session()).toBeNull();
 });
 it.each(['12345','1234567','abcdef'])('rejects invalid signup code %s before native API',async code=>{
  const verify=vi.spyOn(supabase.auth,'verifyOtp');await expect(setup().service.verifySignupCode('fixture@example.invalid',code)).rejects.toThrow();expect(verify).not.toHaveBeenCalled();
 });
 it('uses recovery type and requires the native PASSWORD_RECOVERY state',async()=>{
  const verify=vi.spyOn(supabase.auth,'verifyOtp').mockResolvedValue({data:{user:session().user,session:session()},error:null});
  const {service,sessions}=setup();Object.assign(sessions,{recoveryMode:signal(false)});
  await expect(service.verifyRecoveryCode('fixture@example.invalid','123456')).rejects.toThrow('recuperación');
  expect(verify).toHaveBeenCalledWith({email:'fixture@example.invalid',token:'123456',type:'recovery'});
  Object.assign(sessions,{recoveryMode:signal(true)});await service.verifyRecoveryCode('fixture@example.invalid','123456');
 });
 it('does not grant recovery or replace state after a rejected native code',async()=>{
  vi.spyOn(supabase.auth,'verifyOtp').mockResolvedValue({data:{user:null,session:null},error:{code:'otp_expired'} as never});
  const {service,sessions}=setup();const before=sessions.session();
  await expect(service.verifyRecoveryCode('fixture@example.invalid','123456')).rejects.toMatchObject({code:'otp_expired'});expect(sessions.session()).toBe(before);
 });
 it('refuses to mark an old session fresh without a first-factor check',async()=>{await expect(setup().service.completeReauthentication('')).rejects.toThrow('primero');});
 it('requires current password, preserves identity and expires a verified operation',async()=>{const update=vi.spyOn(supabase.auth,'updateUser').mockResolvedValue({data:{user:session().user},error:null});const {service,auth}=setup();await expect(service.changeEmail('new@example.invalid')).rejects.toThrow('identidad');await service.reauthenticate('current','');expect(auth.reauthenticateWithPassword).toHaveBeenCalledWith('current','');await service.changePassword('new-password');expect(update).toHaveBeenCalledWith({password:'new-password'});await service.reauthenticate('current','');vi.advanceTimersByTime(300001);expect(service.hasRecentVerification()).toBe(false);await expect(service.changePassword('another')).rejects.toThrow('identidad');});
 it('cannot reuse verification after switching account or session',async()=>{const {service,sessions}=setup();await service.reauthenticate('current','');sessions.session.set(session('b'));expect(service.hasRecentVerification()).toBe(false);await expect(service.enrollTotp()).rejects.toThrow('identidad');});
 it('does not allow MFA verification to substitute for first-factor reauthentication',async()=>{const {service}=setup();await expect(service.completeReauthentication('123456')).rejects.toThrow('primero');});
 it('clears authorizations and uses global logout without touching inventory',async()=>{const {service,auth}=setup();await service.reauthenticate('current','');await service.logoutGlobal();expect(auth.signOut).toHaveBeenCalledWith('global');expect(service.hasRecentVerification()).toBe(false);expect(service.overview()).toBeNull();});
 it('leaves active factors intact when cancelling an unfinished enrollment',async()=>{vi.mocked(supabase.auth.mfa.listFactors).mockResolvedValue({data:{all:[{id:'active',status:'verified'} as never],totp:[],phone:[],webauthn:[],recovery_code:[]},error:null});const remove=vi.spyOn(supabase.auth.mfa,'unenroll').mockResolvedValue({data:{id:'active'},error:null});await setup().service.discardPendingFactor('active');expect(remove).not.toHaveBeenCalled();});
});
