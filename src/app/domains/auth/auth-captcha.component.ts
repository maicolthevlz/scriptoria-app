import {uiText} from '../../shared/i18n/ui-locale';
import {AfterViewInit,ChangeDetectionStrategy,Component,ElementRef,NgZone,OnDestroy,ViewChild,inject,output,signal} from '@angular/core';
import {environment} from '../../../environments/environment';
interface CaptchaApi {ready(fn:()=>void):void;render(el:HTMLElement,options:Record<string,unknown>):string;reset(id:string):void;remove(id:string):void;}
let load:Promise<CaptchaApi>|undefined;
function api():Promise<CaptchaApi>{
 if(load)return load;
 load=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://js.hcaptcha.com/1/api.js?render=explicit';script.async=true;script.defer=true;
  script.onload=()=>{const sdk=(window as unknown as {hcaptcha:CaptchaApi}).hcaptcha;if(!sdk){reject(new Error('captcha_unavailable'));return;}sdk.ready(()=>resolve(sdk));};script.onerror=()=>{load=undefined;reject(new Error('captcha_unavailable'));};document.head.append(script);
 });return load;
}
@Component({selector:'app-auth-captcha',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,template:`<div #widget></div>@if(error()){<p role="alert">{{ tr('No se pudo cargar la verificación. Revisa la conexión y vuelve a abrir el acceso.') }}</p>}`,styles:[`:host{display:block;margin:12px 0;max-width:100%;overflow-x:auto}`]})
export class AuthCaptchaComponent implements AfterViewInit,OnDestroy {
  readonly tr = uiText;

 @ViewChild('widget',{static:true})widget!:ElementRef<HTMLElement>;readonly tokenChange=output<string>();readonly error=signal(false);private sdk?:CaptchaApi;private id?:string;private destroyed=false;private readonly zone=inject(NgZone);
 async ngAfterViewInit(){if(!environment.authCaptchaSiteKey)return;try{this.sdk=await api();if(this.destroyed)return;const clear=()=>this.zone.run(()=>this.tokenChange.emit(''));this.id=this.sdk.render(this.widget.nativeElement,{sitekey:environment.authCaptchaSiteKey,theme:'dark',callback:(token:string)=>this.zone.run(()=>this.tokenChange.emit(token)),'expired-callback':clear,'error-callback':clear});}catch{if(!this.destroyed)this.error.set(true);}}
 reset(){if(this.sdk&&this.id)this.sdk.reset(this.id);this.tokenChange.emit('');}
 ngOnDestroy(){this.destroyed=true;if(this.sdk&&this.id)this.sdk.remove(this.id);}
}
