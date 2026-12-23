import {uiText} from '../../shared/i18n/ui-locale';
import {ChangeDetectionStrategy,Component,OnInit,inject,signal} from '@angular/core';
import {Router} from '@angular/router';
import {IonContent} from '@ionic/angular/standalone';
import {AuthService,SessionService} from '../../core/services';
import {AuthSecurityService} from '../../core/auth-security.service';
import {AuthCodeComponent} from './auth-code.component';
import {safeAuthError} from './auth-policy';
@Component({standalone:true,imports:[IonContent,AuthCodeComponent],changeDetection:ChangeDetectionStrategy.OnPush,template:`<ion-content><div class="auth-shell"><section><p class="eyebrow">{{ tr('Acceso protegido') }}</p><h1>{{ tr('Tu autenticador') }}</h1><p>{{ tr('Abre Google Authenticator, Authy o 1Password.') }}</p><app-auth-code [value]="code()" (valueChange)="code.set($event)"/><button class="primary" [disabled]="busy()||code().length!==6" (click)="verify()">{{ tr('Verificar y entrar') }}</button><button class="secondary" (click)="exit()">{{ tr('Volver al acceso') }}</button>@if(error()){<p role="alert" class="error">{{tr(error())}}</p>}</section></div></ion-content>`})
export class AuthMfaPage implements OnInit {
  readonly tr = uiText;

 readonly code=signal('');readonly busy=signal(false);readonly error=signal('');private factor='';private readonly security=inject(AuthSecurityService);private readonly router=inject(Router);private readonly auth=inject(AuthService);private readonly sessions=inject(SessionService);
 async ngOnInit(){try{await this.sessions.restore();if(!this.sessions.user()){await this.router.navigateByUrl('/auth/login');return;}const factors=await this.security.factors();if(!factors.length){if(this.sessions.mfaRequired()){this.error.set(uiText("Tu cuenta requiere un factor no compatible con este cliente. Usa el autenticador ya configurado; no desactivaremos su protección."));return;}await this.router.navigateByUrl(this.sessions.recoveryMode()?'/auth/update-password':'/home');return;}this.factor=factors[0]!.id;}catch(e){this.error.set(safeAuthError(e));}}
 async verify(){if(this.busy()||!this.factor)return;this.busy.set(true);try{await this.security.verifyMfa(this.factor,this.code());await this.router.navigateByUrl(this.sessions.recoveryMode()?'/auth/update-password':'/home',{replaceUrl:true});}catch(e){this.error.set(safeAuthError(e));}finally{this.code.set('');this.busy.set(false);}}
 async exit(){await this.auth.signOut();await this.router.navigateByUrl('/auth/login',{replaceUrl:true});}
}
