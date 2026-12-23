import {ChangeDetectionStrategy,Component,DestroyRef,inject,signal} from '@angular/core';
import {MercadoPagoService} from './mercadopago.service';
import {localizedDateFormat,localizedNumberFormat,uiText} from '../../shared/i18n/ui-locale';

@Component({selector:'app-mercadopago-subscription',standalone:true,changeDetection:ChangeDetectionStrategy.OnPush,
 template:`
 <section aria-labelledby="mp-title" class="web-billing" [attr.aria-busy]="billing.busy()">
  <h2 id="mp-title">{{tr('Suscripción con Mercado Pago')}}</h2>
  @if(billing.state();as state){
   <p class="price">{{money(state.price)}} <span>{{tr('/ mes')}}</span></p>
   @if(state.mode==='test'){<p class="test" role="note">{{tr('Modo de prueba: utiliza solo la cuenta compradora y las tarjetas de prueba. No activa beneficios reales.')}}</p>}
   <p role="status">{{status(state.subscription?.status)}}</p>
   @if(state.subscription?.paidUntil;as date){<p>{{tr('Período pagado hasta {date}',{date:dateLabel(date)})}}</p>}
   @if(state.subscription?.nextPaymentAt;as date){<p>{{tr('Próximo cobro previsto: {date}',{date:dateLabel(date)})}}</p>}
   @if(!state.subscription||state.subscription.status==='CANCELED'){
    <p>{{tr('Suscripción mensual con renovación automática. Confirma el precio y las condiciones en Mercado Pago.')}}</p>
    <button type="button" [disabled]="billing.busy()" (click)="billing.run('create')">{{tr('Preparar suscripción')}}</button>
   }
   @if(billing.checkout();as checkout){
    @if(state.subscription?.status==='PENDING'){
     <a class="checkout" [href]="checkout" target="_blank" rel="noopener noreferrer">{{tr('Continuar al pago seguro')}}</a>
     <p>{{tr('Los datos de pago se introducen únicamente en Mercado Pago. Al volver, actualiza el estado.')}}</p>
    }
   }
   @if(state.subscription?.canCancel){<button type="button" class="secondary" [disabled]="billing.busy()" (click)="confirmCancel.set(true)">{{tr('Cancelar renovación')}}</button>}
  }@else if(billing.busy()){<p role="status">{{tr('Consultando suscripción…')}}</p>}
  <button type="button" class="secondary" [disabled]="billing.busy()" (click)="billing.run('refresh')">{{tr('Actualizar y recuperar estado')}}</button>
  @if(confirmCancel()){
   <section class="confirmation" role="group" aria-labelledby="mp-cancel-title">
    <h3 id="mp-cancel-title">{{tr('¿Cancelar la renovación?')}}</h3>
    <p>{{tr('No se harán nuevos cobros. Conservas los beneficios hasta terminar el período pagado y tus obras permanecen disponibles.')}}</p>
    <button type="button" [disabled]="billing.busy()" (click)="cancel()">{{tr('Confirmar cancelación')}}</button>
    <button type="button" class="secondary" (click)="confirmCancel.set(false)">{{tr('Volver')}}</button>
   </section>
  }
  @if(billing.error();as error){<p role="alert">{{error}}</p>}
 </section>`,
 styles:[`.web-billing{display:grid;gap:12px;padding:20px;border:1px solid var(--scr-border);border-radius:var(--scr-radius-lg);background:var(--scr-surface);min-width:0}.web-billing h2,.web-billing p{margin:0;overflow-wrap:anywhere}.price{font-size:1.5rem;font-weight:700}.price span{font-size:1rem;font-weight:400}.web-billing p{line-height:1.5;color:var(--scr-text-secondary)}button,.checkout{min-height:48px;border-radius:var(--scr-radius-md);padding:12px 16px;border:1px solid var(--scr-gold);background:var(--scr-gold);color:var(--scr-text-on-accent,#171b18);font:inherit;text-align:center;cursor:pointer}.secondary{background:transparent;color:var(--scr-text-primary);border-color:var(--scr-border)}button:disabled{opacity:.6;cursor:wait}.test,.confirmation{border:1px solid var(--scr-border);border-radius:var(--scr-radius-md);padding:12px}.confirmation{display:grid;gap:12px}.checkout:focus-visible,button:focus-visible{outline:3px solid var(--scr-gold);outline-offset:3px}`]})
export class MercadoPagoSubscriptionComponent{
 readonly billing=inject(MercadoPagoService);readonly tr=uiText;readonly confirmCancel=signal(false);
 constructor(){const refresh=()=>{if(document.visibilityState==='visible')void this.billing.run('refresh');};if(typeof document!=='undefined'){document.addEventListener('visibilitychange',refresh);inject(DestroyRef).onDestroy(()=>document.removeEventListener('visibilitychange',refresh));}}
 money(amount:number){return localizedNumberFormat({style:'currency',currency:'COP',maximumFractionDigits:0}).format(amount);}
 dateLabel(value:string){return localizedDateFormat({dateStyle:'medium'}).format(new Date(value));}
 status(value:string|undefined){
  switch(value){
   case 'ACTIVE':return uiText('Pago confirmado.');case 'CANCELED_PAID':return uiText('Renovación cancelada; el período pagado sigue disponible.');
   case 'AUTHORIZED':case 'AWAITING_PAYMENT':return uiText('Suscripción autorizada; esperamos la confirmación del pago.');
   case 'PENDING':return uiText('Pago pendiente. No necesitas crear otra suscripción.');
   case 'PAUSED':return uiText('Suscripción pausada. Revisa el pago en Mercado Pago.');
   case 'PAYMENT_FAILED':return uiText('El pago fue rechazado. Revisa el medio de pago en Mercado Pago; no crees otra suscripción.');
   case 'EXPIRED':return uiText('El período Premium terminó o el pago fue revertido. Tus obras siguen disponibles.');
   case 'CANCELED':return uiText('Suscripción cancelada.');case 'CREATING':return uiText('Estamos recuperando la suscripción. No repitas el pago.');
   default:return uiText('Todavía no tienes una suscripción de Mercado Pago.');
  }
 }
 async cancel(){this.confirmCancel.set(false);await this.billing.run('cancel');}
}
