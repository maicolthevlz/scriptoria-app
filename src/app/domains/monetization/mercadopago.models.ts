export interface MercadoPagoStatus {
 readonly mode:'test'|'live';readonly price:number;readonly currency:'COP';
 readonly subscription:null|{
  readonly status:'CREATING'|'PENDING'|'AWAITING_PAYMENT'|'ACTIVE'|'PAUSED'|'CANCELED'|'CANCELED_PAID'|'PAYMENT_FAILED'|'EXPIRED';
  readonly paidUntil:string|null;readonly nextPaymentAt:string|null;
  readonly checkoutUrl:string|null;readonly canCancel:boolean;readonly benefitsActive:boolean;
 };
}
/** Public opt-in channel. Native defaults to Play, never an external checkout. */
export function canUseWebBilling(enabled:boolean,directAndroid:boolean,native:boolean,platform='android'):boolean{
 return enabled&&(!native||(directAndroid&&platform==='android'));
}
export function safeMercadoPagoCheckout(value:string|null):string|null{
 if(!value)return null;
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='www.mercadopago.com.co'
  &&u.pathname==='/subscriptions/checkout'&&!u.username&&!u.password&&u.searchParams.has('preapproval_id')?u.href:null;}
 catch{return null;}
}
