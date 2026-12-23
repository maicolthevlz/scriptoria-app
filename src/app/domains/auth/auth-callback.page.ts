import {uiText} from '../../shared/i18n/ui-locale';
import {ChangeDetectionStrategy,Component,OnInit,inject,signal} from '@angular/core';
import {Router,RouterLink} from '@angular/router';
import {SessionService} from '../../core/services';
import {AuthSecurityService} from '../../core/auth-security.service';
import {IonContent} from '@ionic/angular/standalone';
@Component({standalone:true,imports:[RouterLink,IonContent],changeDetection:ChangeDetectionStrategy.OnPush,template:`<ion-content><div class="auth-shell"><section><h1>{{error()?tr('No se pudo confirmar el acceso'):tr('Confirmando tu acceso…')}}</h1>@if(error()){<p role="alert">{{ tr('El enlace no es válido o ha expirado.') }}</p><a routerLink="/auth/login">{{ tr('Volver a iniciar sesión') }}</a>}</section></div></ion-content>`})
export class AuthCallbackPage implements OnInit {
  readonly tr = uiText;

 readonly error=signal(false);private readonly sessions=inject(SessionService);private readonly security=inject(AuthSecurityService);private readonly router=inject(Router);
 async ngOnInit(){try{await this.security.validateCallback();const target=this.sessions.mfaRequired()?'/auth/mfa':this.sessions.recoveryMode()?'/auth/update-password':'/home';history.replaceState({},'',location.pathname);await this.router.navigateByUrl(target,{replaceUrl:true});}catch{history.replaceState({},'',location.pathname);this.error.set(true);}}
}
