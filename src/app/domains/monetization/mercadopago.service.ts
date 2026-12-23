import {Injectable,computed,effect,inject,signal,untracked} from '@angular/core';
import {Capacitor} from '@capacitor/core';
import {SessionService} from '../../core/services';
import {SupabaseMercadoPagoRepository} from '../../data/supabase/supabase-mercadopago.repository';
import {environment} from '../../../environments/environment';
import {EntitlementsService} from './entitlements.service';
import {uiText} from '../../shared/i18n/ui-locale';
import {canUseWebBilling,MercadoPagoStatus,safeMercadoPagoCheckout} from './mercadopago.models';

@Injectable({providedIn:'root'})
export class MercadoPagoService{
 private readonly sessions=inject(SessionService);private readonly entitlements=inject(EntitlementsService);
 private readonly repository=inject(SupabaseMercadoPagoRepository);
 readonly enabled=canUseWebBilling(environment.mercadoPago?.enabled===true,environment.mercadoPago?.directAndroid===true,Capacitor.isNativePlatform(),Capacitor.getPlatform());
 readonly state=signal<MercadoPagoStatus|null>(null);readonly busy=signal(false);readonly error=signal<string|null>(null);
 readonly checkout=computed(()=>safeMercadoPagoCheckout(this.state()?.subscription?.checkoutUrl??null));
 private generation=0;
 constructor(){effect(()=>{const user=this.sessions.user()?.id;untracked(()=>{this.generation++;this.state.set(null);this.busy.set(false);this.error.set(null);if(user&&this.enabled)void this.run('refresh');});});}
 async run(action:'create'|'status'|'refresh'|'cancel'):Promise<void>{
  if(!this.enabled||this.busy()||!this.sessions.isAuthenticated()||!this.sessions.user()?.id)return;
  const generation=this.generation,actor=this.sessions.user()?.id;this.busy.set(true);this.error.set(null);
  try{
   const response=await this.repository.request(action,actor!);
   if(generation!==this.generation||actor!==this.sessions.user()?.id)return;
   this.state.set(response);
   // Re-read server rights. Never derive authorization from checkout or status.
   await this.entitlements.refresh();
  }catch{if(generation===this.generation)this.error.set(uiText('No pudimos consultar el pago. No vuelvas a pagar: actualiza el estado en unos momentos.'));}
  finally{if(generation===this.generation)this.busy.set(false);}
 }
}
