import {describe,it,expect} from 'vitest';
import {canUseWebBilling,safeMercadoPagoCheckout} from './mercadopago.models';
describe('External Premium checkout boundaries',()=>{
 it('keeps external billing off in native Play and iOS editions',()=>{expect(canUseWebBilling(true,false,true)).toBe(false);expect(canUseWebBilling(true,true,true)).toBe(true);expect(canUseWebBilling(true,true,true,'ios')).toBe(false);expect(canUseWebBilling(true,false,false,'web')).toBe(true);expect(canUseWebBilling(false,true,true)).toBe(false);});
 it('only opens official Colombian hosted checkout',()=>{expect(safeMercadoPagoCheckout('javascript:alert(1)')).toBeNull();expect(safeMercadoPagoCheckout('https://www.mercadopago.com.co.evil.invalid/subscriptions/checkout?preapproval_id=a')).toBeNull();expect(safeMercadoPagoCheckout('https://user:pass@www.mercadopago.com.co/subscriptions/checkout?preapproval_id=a')).toBeNull();expect(safeMercadoPagoCheckout('https://www.mercadopago.com.co/subscriptions/checkout?preapproval_id=a')).toContain('mercadopago.com.co');});
});
