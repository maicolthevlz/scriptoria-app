import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy, Component, OnDestroy, signal, inject, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { AuthService, SessionService } from '../../core/services';
import { ScriptoriaBrandComponent } from '../../shared/components/scriptoria-brand.component';
import { AuthSecurityService } from '../../core/auth-security.service';
import { AuthCodeComponent } from './auth-code.component';
import { AUTH_EMAIL_CODE_EXPIRY_SECONDS, safeAuthError } from './auth-policy';
import {AuthCaptchaComponent} from './auth-captcha.component';
import {environment} from '../../../environments/environment';
import {AuthEnvironmentNoticeComponent} from './auth-environment-notice.component';
@Component({standalone:true,imports:[AuthEnvironmentNoticeComponent,FormsModule,RouterLink,IonContent,ScriptoriaBrandComponent,AuthCodeComponent,AuthCaptchaComponent],changeDetection:ChangeDetectionStrategy.OnPush,
 template:`<ion-content><div class="auth-shell"><header><a routerLink="/welcome"><app-scriptoria-brand variant="horizontal" [size]="38" /></a></header><section class="auth-premium"><p class="eyebrow">{{ tr('Tu estudio narrativo') }}</p><h1>{{ tr('Vuelve a tus historias') }}</h1><p class="muted">{{ tr('Una misma cuenta. Todos tus mundos.') }}</p><app-auth-environment-notice /><button class="secondary" [disabled]="busy()" (click)="google()">{{ tr('Continuar con Google') }}</button><div class="auth-methods" role="group" [attr.aria-label]="tr('Método de acceso')"><button [attr.aria-pressed]="mode()==='PASSWORD'" [disabled]="busy()" (click)="mode.set('PASSWORD')">{{ tr('Correo + contraseña') }}</button><button [attr.aria-pressed]="mode()==='OTP'" [disabled]="busy()" (click)="mode.set('OTP')">{{ tr('Código por correo') }}</button></div><app-auth-captcha (tokenChange)="captchaToken.set($event)" /><form (ngSubmit)="submit()"><label>{{ tr('Correo electrónico') }}<input name="email" type="email" autocomplete="email" required [(ngModel)]="email" [disabled]="busy()||(sent()&&mode()==='OTP')"></label>@if(mode()==='PASSWORD'){<label>{{ tr('Contraseña') }}<input name="password" type="password" autocomplete="current-password" required [(ngModel)]="password"></label><button class="primary" [disabled]="busy()||!email||!password">{{ tr('Entrar') }}</button><a class="auth-alt-action" routerLink="/auth/forgot-password">{{ tr('¿Olvidaste tu contraseña?') }}</a>}@else{@if(sent()){<app-auth-code [value]="code()" (valueChange)="code.set($event)" [disabled]="busy()"/><p role="status">{{ tr('Si el correo está registrado, recibirás un código. Validez indicada: {p0} s; el servidor decide su expiración.', {p0: (remaining())}) }}</p><button class="primary" [disabled]="busy()||code().length!==6||remaining()===0">{{ tr('Verificar código') }}</button><button type="button" class="secondary" [disabled]="busy()||cooldown()>0" (click)="send()">{{cooldown()>0?'Reenviar en '+cooldown()+' s':tr('Reenviar código')}}</button><button type="button" [disabled]="busy()" (click)="resetCode()">{{ tr('Cambiar correo') }}</button>}@else{<button class="primary" [disabled]="busy()||!email">{{ tr('Enviar código a mi correo') }}</button>}}</form>@if(mode()==='OTP'&&!sent()){<button type="button" class="secondary" [disabled]="busy()||!email" (click)="resumeCode()">{{ tr('Ya tengo un código de acceso') }}</button>}@if(error()){<p class="error" role="alert">{{tr(error())}}</p>}<a class="auth-alt-action" routerLink="/auth/register">{{ tr('Crear una cuenta') }}</a><p class="legal-links"><a routerLink="/legal/privacidad">{{ tr('Privacidad') }}</a> · <a routerLink="/legal/terminos">{{ tr('Condiciones') }}</a></p></section></div></ion-content>`,
 styles:[`.auth-premium{background:linear-gradient(150deg,rgba(23,17,40,.65),rgba(8,6,15,.95));border:1px solid var(--scr-border,rgba(185,167,255,.11));border-radius:20px;padding:clamp(20px,5vw,40px);box-shadow:0 20px 70px #0005}.auth-premium h1{font-family:var(--scr-font-heading,Georgia);font-size:clamp(2rem,5vw,3rem)}.auth-premium button{min-height:44px}.auth-methods{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:20px 0}.auth-methods button{border:1px solid var(--scr-border);border-radius:8px;padding:8px;background:transparent;color:inherit}.auth-methods button[aria-pressed=true]{background:var(--scr-surface-selected);border-color:var(--scr-primary)}.legal-links{text-align:center;font-size:.85rem}`]})
export class AuthLoginPage implements OnDestroy {
  readonly tr = uiText;

 @ViewChild(AuthCaptchaComponent) captcha?:AuthCaptchaComponent;readonly captchaToken=signal('');
 private readonly auth=inject(AuthService);private readonly sessions=inject(SessionService);readonly security=inject(AuthSecurityService);private readonly router=inject(Router);
 email='';password='';readonly mode=signal<'PASSWORD'|'OTP'>('PASSWORD');readonly code=signal('');readonly busy=signal(false);readonly sent=signal(false);readonly error=signal('');readonly remaining=signal(0);readonly cooldown=signal(0);private expiry=0;
 private timer:ReturnType<typeof setInterval>|undefined;
 constructor(){this.startClock();}
 private startClock(){if(this.timer!==undefined)return;this.timer=setInterval(()=>{this.remaining.set(Math.max(0,Math.ceil((this.expiry-Date.now())/1000)));this.cooldown.set(Math.max(0,Math.ceil((this.security.sendAvailableAt()-Date.now())/1000)));},1000);}
 ngOnDestroy(){clearInterval(this.timer);this.timer=undefined;this.password='';this.code.set('');}
 ionViewDidLeave(){this.ngOnDestroy();}
 ionViewWillEnter(){this.startClock();}
 resetCode(){this.sent.set(false);this.code.set('');}
 resumeCode(){if(this.busy()||!this.email.trim())return;this.sent.set(true);this.code.set('');const ttl=environment.authEmailOtpExpirySeconds??AUTH_EMAIL_CODE_EXPIRY_SECONDS;this.expiry=Date.now()+ttl*1000;this.remaining.set(ttl);}
 private async run(task:()=>Promise<void>){if(this.busy())return;this.busy.set(true);this.error.set('');try{await task();}catch(e){this.error.set(safeAuthError(e));}finally{this.password='';this.captcha?.reset();this.busy.set(false);}}
 private async finish(){await this.router.navigateByUrl(this.sessions.mfaRequired()?'/auth/mfa':'/home',{replaceUrl:true});}
 google(){void this.run(()=>this.security.signInGoogle());}
 send(){void this.run(async()=>{await this.security.sendEmailCode(this.email,this.captchaToken()||undefined);this.sent.set(true);this.code.set('');const ttl=environment.authEmailOtpExpirySeconds??AUTH_EMAIL_CODE_EXPIRY_SECONDS;this.expiry=Date.now()+ttl*1000;this.remaining.set(ttl);this.cooldown.set(60);});}
 submit(){if(this.mode()==='OTP'&&!this.sent()){this.send();return;}void this.run(async()=>{if(this.mode()==='PASSWORD')await this.auth.signIn(this.email,this.password,this.captchaToken()||undefined);else await this.security.verifyEmailCode(this.email,this.code());await this.finish();});}
}
