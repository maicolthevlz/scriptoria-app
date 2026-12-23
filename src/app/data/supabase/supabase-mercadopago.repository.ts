import {Injectable} from '@angular/core';
import {supabase} from '../../core/services';
import type {MercadoPagoStatus} from '../../domains/monetization/mercadopago.models';

@Injectable({providedIn:'root'})
export class SupabaseMercadoPagoRepository {
 async request(action:'create'|'status'|'refresh'|'cancel',expectedUserId:string):Promise<MercadoPagoStatus>{
  const {data,error}=await supabase.functions.invoke('mercadopago-subscription',{body:{action,expectedUserId}});
  if(error||!data||data.error)throw new Error('billing_unavailable');
  return data as MercadoPagoStatus;
 }
}
