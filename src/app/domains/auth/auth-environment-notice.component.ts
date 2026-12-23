import {ChangeDetectionStrategy,Component} from '@angular/core';
import {environment} from '../../../environments/environment';
import {uiLocale} from '../../shared/i18n/ui-locale';
@Component({selector:'app-auth-environment-notice',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 template:`@if(channel){<aside role="note"><strong>{{heading}}</strong><p>{{message}}</p></aside>}`,
 styles:[`aside{margin:16px 0;padding:14px 16px;border:1px solid var(--scr-border);border-radius:10px;background:var(--scr-surface);color:var(--scr-text-primary);font-size:.85rem;line-height:1.55}strong{display:block}p{margin:5px 0 0;overflow-wrap:anywhere}`]})
export class AuthEnvironmentNoticeComponent{
 readonly channel=environment.distributionChannel;
 get heading():string{return this.channel==='STAGING'?(uiLocale().startsWith('en')?'Test environment':'Entorno de pruebas'):(uiLocale().startsWith('en')?'Use your Scriptoria account':'Tu cuenta habitual');}
 get message():string{return this.channel==='STAGING'?(uiLocale().startsWith('en')?'This build uses separate test accounts. Your usual account and projects belong to the main Scriptoria app.':'Esta versión usa cuentas de prueba independientes. Tu cuenta habitual y tus obras pertenecen a la app principal de Scriptoria.'):(uiLocale().startsWith('en')?'Sign in with your usual Scriptoria account. Ads in this preview remain in test mode.':'Entra con tu cuenta habitual de Scriptoria. Los anuncios de esta vista previa siguen en modo de prueba.');}
}
