import '@angular/compiler';
import {describe,it,expect,vi,beforeEach} from 'vitest';
const invoke=vi.hoisted(()=>vi.fn());
vi.mock('../../core/services',()=>({supabase:{functions:{invoke}}}));
import {SupabaseMercadoPagoRepository} from './supabase-mercadopago.repository';
describe('Mercado Pago data boundary',()=>{
 beforeEach(()=>invoke.mockReset());
 it('binds the server request to the expected user without client price or benefits',async()=>{
  const data={mode:'test',subscription:null};invoke.mockResolvedValue({data,error:null});
  expect(await new SupabaseMercadoPagoRepository().request('cancel','user-a')).toEqual(data);
  expect(invoke).toHaveBeenCalledWith('mercadopago-subscription',{body:{action:'cancel',expectedUserId:'user-a'}});
 });
 it('fails closed on backend or transport errors',async()=>{
  for(const response of [{data:null,error:{}},{data:{error:'internal'},error:null}]){
   invoke.mockResolvedValueOnce(response);await expect(new SupabaseMercadoPagoRepository().request('refresh','a')).rejects.toThrow('billing_unavailable');
  }
 });
});
