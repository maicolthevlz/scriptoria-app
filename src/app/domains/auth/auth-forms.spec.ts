import '@angular/compiler';
import {createEnvironmentInjector, EnvironmentInjector, runInInjectionContext, signal} from '@angular/core';
import {FormBuilder} from '@angular/forms';
import {Router} from '@angular/router';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {RegisterPage, ForgotPasswordPage} from '../../features/pages';
import {AuthSecurityService} from '../../core/auth-security.service';
import type {AuthService} from '../../core/services';
import type {LegalRepository} from '../../data/repositories/legal.repository';
import type {AuthCaptchaComponent} from './auth-captcha.component';
import {SecurityPage} from './security.page';

// The form controllers do not render Ionic. Browser coverage exercises the
// real Ionic components; these tests isolate form state from its DOM runtime.
vi.mock('@ionic/angular/standalone',()=>({IonContent:class {},IonSpinner:class {}}));

describe('native signup and recovery forms',()=>{
  afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
  it('waits after signup, resends to the original identity and clears secrets/CAPTCHA',async()=>{
    vi.useFakeTimers();
    const security={sendAvailableAt:signal(0),resendConfirmation:vi.fn(async()=>{})};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security}],null as unknown as EnvironmentInjector);
    const auth={signUp:vi.fn(async()=>false)};
    const page=runInInjectionContext(injector,()=>new RegisterPage(new FormBuilder(),auth as unknown as AuthService,{navigateByUrl:vi.fn()} as unknown as Router,{} as LegalRepository));
    const reset=vi.fn();page.captcha={reset} as unknown as AuthCaptchaComponent;
    page.form.setValue({name:'Test',email:'first@example.invalid',password:'password-fixture',confirm:'password-fixture',terms:true,minimumAge:true});
    try{
      page.form.controls.minimumAge.setValue(false);page.submit();expect(auth.signUp).not.toHaveBeenCalled();
      page.form.controls.minimumAge.setValue(true);
      page.submit();await Promise.resolve();await Promise.resolve();await Promise.resolve();
      expect(page.confirmation()).toBe(true);expect(page.resendCooldown()).toBe(60);
      expect(page.form.controls.password.value).toBe('');expect(reset).toHaveBeenCalledOnce();
      page.resendConfirmation();expect(security.resendConfirmation).not.toHaveBeenCalled();
      page.form.controls.email.setValue('other@example.invalid');vi.advanceTimersByTime(60_000);
      page.resendConfirmation();await Promise.resolve();await Promise.resolve();
      expect(security.resendConfirmation).toHaveBeenCalledWith('first@example.invalid',undefined);
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('never skips the OTP page even if an older Auth adapter reports an active session',async()=>{
    const security={sendAvailableAt:signal(0)},router={navigateByUrl:vi.fn()},legal={recordAcceptance:vi.fn()};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new RegisterPage(new FormBuilder(),{signUp:vi.fn(async()=>true)} as unknown as AuthService,router as unknown as Router,legal as unknown as LegalRepository));
    try{page.form.setValue({name:'Test',email:'fixture@example.invalid',password:'password-fixture',confirm:'password-fixture',terms:true,minimumAge:true});page.submit();
      await vi.waitFor(()=>expect(page.confirmation()).toBe(true));expect(router.navigateByUrl).not.toHaveBeenCalled();expect(legal.recordAcceptance).not.toHaveBeenCalled();
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('submits the existing OTP with Enter and never repeats signup; failed codes remain recoverable',async()=>{
    const security={sendAvailableAt:signal(0),verifySignupCode:vi.fn().mockRejectedValueOnce({code:'otp_expired'}).mockResolvedValue(undefined),sessions:{mfaRequired:()=>false}};
    const router={navigateByUrl:vi.fn(async()=>true)},auth={signUp:vi.fn()},legal={recordAcceptance:vi.fn(async()=>{})};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new RegisterPage(new FormBuilder(),auth as unknown as AuthService,router as unknown as Router,legal as unknown as LegalRepository));
    try{page.form.controls.email.setValue('fixture@example.invalid');page.resumeConfirmation();page.confirmationCode.set('123456');page.submit();page.submit();
      await vi.waitFor(()=>expect(page.busy()).toBe(false));expect(security.verifySignupCode).toHaveBeenCalledOnce();expect(page.error()).toContain('expirado');expect(page.confirmationCode()).toBe('');expect(router.navigateByUrl).not.toHaveBeenCalled();
      page.confirmationCode.set('654321');page.submit();await vi.waitFor(()=>expect(router.navigateByUrl).toHaveBeenCalledWith('/home',{replaceUrl:true}));expect(auth.signUp).not.toHaveBeenCalled();
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('cannot bypass the resend cooldown by returning to registration and resuming',()=>{
    vi.useFakeTimers();const security={sendAvailableAt:signal(Date.now()+45000),resendConfirmation:vi.fn()};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new RegisterPage(new FormBuilder(),{} as AuthService,{} as Router,{} as LegalRepository));
    try{page.form.controls.email.setValue('fixture@example.invalid');page.resumeConfirmation();expect(page.resendCooldown()).toBe(45);page.resendConfirmation();expect(security.resendConfirmation).not.toHaveBeenCalled();
      vi.advanceTimersByTime(45000);expect(page.resendCooldown()).toBe(0);
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('reflects the shared cooldown after a failed resend instead of encouraging repeated requests',async()=>{
    const available=signal(0),security={sendAvailableAt:available,resendConfirmation:vi.fn(async()=>{available.set(Date.now()+60000);throw {status:429};})};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new RegisterPage(new FormBuilder(),{} as AuthService,{} as Router,{} as LegalRepository));
    try{page.form.controls.email.setValue('fixture@example.invalid');page.resumeConfirmation();page.resendConfirmation();
      await vi.waitFor(()=>expect(page.resendCooldown()).toBeGreaterThan(0));expect(page.error()).toContain('Espera');page.resendConfirmation();expect(security.resendConfirmation).toHaveBeenCalledOnce();
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('resets an already-used CAPTCHA even when native password recovery fails',async()=>{
    const auth={resetPassword:vi.fn(async()=>{throw {status:429};})};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:{}},{provide:Router,useValue:{}}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new ForgotPasswordPage(new FormBuilder(),auth as unknown as AuthService));
    const reset=vi.fn();page.captcha={reset} as unknown as AuthCaptchaComponent;
    page.form.setValue({email:'fixture@example.invalid'});page.submit();
    await Promise.resolve();await Promise.resolve();await Promise.resolve();
    expect(reset).toHaveBeenCalledOnce();expect(page.sent()).toBe(false);expect(page.error()).not.toBe('');
    page.ngOnDestroy();injector.destroy();
  });
  it('verifies signup against the original email and routes through MFA without another email',async()=>{
    const security={sendAvailableAt:signal(0),sessions:{mfaRequired:()=>true},verifySignupCode:vi.fn(async()=>{})};
    const router={navigateByUrl:vi.fn(async()=>true)},legal={recordAcceptance:vi.fn(async()=>{})};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new RegisterPage(new FormBuilder(),{} as AuthService,router as unknown as Router,legal as unknown as LegalRepository));
    try{page.form.controls.email.setValue('first@example.invalid');page.resumeConfirmation();page.form.controls.email.setValue('other@example.invalid');page.confirmationCode.set('123456');page.verifyConfirmation();
      await vi.waitFor(()=>expect(router.navigateByUrl).toHaveBeenCalledWith('/auth/mfa',{replaceUrl:true}));
      expect(security.verifySignupCode).toHaveBeenCalledExactlyOnceWith('first@example.invalid','123456');expect(legal.recordAcceptance).not.toHaveBeenCalled();expect(page.confirmationCode()).toBe('');
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('supports recovery resume after reload without sending another email',async()=>{
    const security={sessions:{mfaRequired:()=>false},verifyRecoveryCode:vi.fn(async()=>{})},router={navigateByUrl:vi.fn(async()=>true)};
    const auth={resetPassword:vi.fn()};const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security},{provide:Router,useValue:router}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new ForgotPasswordPage(new FormBuilder(),auth as unknown as AuthService));
    try{page.form.controls.email.setValue('first@example.invalid');page.resume();page.form.controls.email.setValue('other@example.invalid');page.code.set('654321');page.verify();
      await vi.waitFor(()=>expect(router.navigateByUrl).toHaveBeenCalledWith('/auth/update-password',{replaceUrl:true}));
      expect(security.verifyRecoveryCode).toHaveBeenCalledExactlyOnceWith('first@example.invalid','654321');expect(auth.resetPassword).not.toHaveBeenCalled();expect(page.code()).toBe('');
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('keeps recovery resend in cooldown and uses the original identity',async()=>{
    vi.useFakeTimers();const auth={resetPassword:vi.fn(async()=>{})};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:{}},{provide:Router,useValue:{}}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new ForgotPasswordPage(new FormBuilder(),auth as unknown as AuthService));
    try{page.form.controls.email.setValue('first@example.invalid');page.submit();await Promise.resolve();await Promise.resolve();await Promise.resolve();
      expect(page.cooldown()).toBe(60);page.resend();expect(auth.resetPassword).toHaveBeenCalledOnce();
      page.form.controls.email.setValue('other@example.invalid');vi.advanceTimersByTime(60000);page.resend();await Promise.resolve();await Promise.resolve();
      expect(auth.resetPassword).toHaveBeenLastCalledWith('first@example.invalid',undefined);
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('verifies the recipient actually sent even if email changes during the request',async()=>{
    let complete!:()=>void;const auth={resetPassword:vi.fn(()=>new Promise<void>(resolve=>{complete=resolve;}))};
    const security={sessions:{mfaRequired:()=>false},verifyRecoveryCode:vi.fn(async()=>{})},router={navigateByUrl:vi.fn(async()=>true)};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security},{provide:Router,useValue:router}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new ForgotPasswordPage(new FormBuilder(),auth as unknown as AuthService));
    try{page.form.controls.email.setValue('original@example.invalid');page.submit();page.form.controls.email.setValue('changed@example.invalid');complete();
      await vi.waitFor(()=>expect(page.sent()).toBe(true));page.code.set('123456');page.verify();
      await vi.waitFor(()=>expect(security.verifyRecoveryCode).toHaveBeenCalledExactlyOnceWith('original@example.invalid','123456'));
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('retries TOTP without consuming the already-verified email OTP again',async()=>{
    vi.useFakeTimers();
    const security={sendAvailableAt:signal(0),verifyEmailCode:vi.fn(async()=>{}),completeReauthentication:vi.fn().mockRejectedValueOnce(new Error('Incorrect TOTP')).mockResolvedValue(undefined),discardPendingReauthentication:vi.fn(async()=>{}),sessions:{user:()=>({email:'fixture@example.invalid'})}};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security},{provide:Router,useValue:{}}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new SecurityPage());
    try{
      page.emailCode.set('123456');page.totpCode.set('000000');page.verifyReauth();
      await Promise.resolve();await Promise.resolve();await Promise.resolve();
      expect(page.busy()).toBe(false);expect(page.emailVerified).toBe(true);
      page.totpCode.set('654321');page.verifyReauth();
      await Promise.resolve();await Promise.resolve();await Promise.resolve();
      expect(security.verifyEmailCode).toHaveBeenCalledOnce();
      expect(security.completeReauthentication).toHaveBeenLastCalledWith('654321');expect(page.emailVerified).toBe(false);
    }finally{page.ngOnDestroy();injector.destroy();}
  });
  it('forwards CAPTCHA for security email reauthentication and resets it',async()=>{
    vi.useFakeTimers();
    const security={sendAvailableAt:signal(0),discardPendingReauthentication:vi.fn(async()=>{}),sendEmailCode:vi.fn(async()=>{}),sessions:{user:()=>({email:'fixture@example.invalid'})}};
    const injector=createEnvironmentInjector([{provide:AuthSecurityService,useValue:security},{provide:Router,useValue:{}}],null as unknown as EnvironmentInjector);
    const page=runInInjectionContext(injector,()=>new SecurityPage()),reset=vi.fn();
    page.captcha={reset} as unknown as AuthCaptchaComponent;page.captchaToken.set('public-captcha-response');
    try{
      page.sendReauth();await Promise.resolve();await Promise.resolve();await Promise.resolve();await Promise.resolve();
      expect(security.sendEmailCode).toHaveBeenCalledWith('fixture@example.invalid','public-captcha-response');expect(reset).toHaveBeenCalledOnce();
    }finally{page.ngOnDestroy();injector.destroy();}
  });
});
