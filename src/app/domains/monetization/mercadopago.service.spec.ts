import '@angular/compiler';
import {signal} from '@angular/core';
import {beforeEach,describe,it,expect,vi} from 'vitest';
const m=vi.hoisted(()=>({invoke:vi.fn()}));
vi.mock('../../core/services',()=>({SessionService:class{},supabase:{functions:{invoke:m.invoke}}}));
import {MercadoPagoService} from './mercadopago.service';
describe('Mercado Pago UI orchestration uses existing server rights',()=>{
 let actor:string,refresh:ReturnType<typeof vi.fn>,service:MercadoPagoService;
 beforeEach(()=>{actor='a';m.invoke.mockReset();refresh=vi.fn(async()=>{});
  service=Object.assign(Object.create(MercadoPagoService.prototype),{repository:{request:m.invoke},sessions:{isAuthenticated:()=>true,user:()=>({id:actor})},entitlements:{refresh},enabled:true,generation:0,state:signal(null),busy:signal(false),error:signal(null)});
 });
 it('guards double taps until the existing entitlement refresh finishes',async()=>{
  let complete!:(value:unknown)=>void;m.invoke.mockReturnValue(new Promise(resolve=>complete=resolve));
  const first=service.run('create');await service.run('create');expect(m.invoke).toHaveBeenCalledTimes(1);
  complete({mode:'test',price:14900,currency:'COP',subscription:null});await first;
  expect(refresh).toHaveBeenCalledOnce();expect(service.busy()).toBe(false);
 });
 it('discards an old account response after switching users',async()=>{
  let complete!:(value:unknown)=>void;m.invoke.mockReturnValue(new Promise(resolve=>complete=resolve));const pending=service.run('refresh');actor='b';
  complete({mode:'test',subscription:{status:'ACTIVE',benefitsActive:true}});await pending;
  expect(service.state()).toBeNull();expect(refresh).not.toHaveBeenCalled();
 });
 it('keeps failures recoverable and never echoes provider internals',async()=>{
  m.invoke.mockRejectedValue(Error('sensitive-provider-detail'));await service.run('refresh');expect(service.busy()).toBe(false);expect(service.error()).not.toContain('sensitive-provider-detail');expect(refresh).not.toHaveBeenCalled();
 });
 it('asserts the expected account without supplying an amount or granting authority',async()=>{
  m.invoke.mockResolvedValue({mode:'test',subscription:null});await service.run('cancel');
  expect(m.invoke).toHaveBeenCalledWith('cancel','a');
 });
});
