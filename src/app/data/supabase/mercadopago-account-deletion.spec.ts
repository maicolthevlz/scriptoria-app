import {beforeEach,describe,it,expect,vi} from 'vitest';
const m=vi.hoisted(()=>({read:vi.fn(),invoke:vi.fn(),rpc:vi.fn()}));
vi.mock('../../core/services',()=>({SessionService:class{},supabase:{from:()=>{const q={select:()=>q,eq:()=>q,neq:()=>q,maybeSingle:m.read};return q;},functions:{invoke:m.invoke},rpc:m.rpc}}));
import {SupabaseAccountDataRepository} from './supabase-account-data.repository';
describe('Cancel external billing before account deletion',()=>{
 let actor:string,repo:SupabaseAccountDataRepository;
 beforeEach(()=>{vi.clearAllMocks();actor='user-a';m.read.mockResolvedValue({data:{id:'owned-sub'},error:null});m.invoke.mockResolvedValue({data:{mode:'live',subscription:{status:'CANCELED_PAID'}},error:null});m.rpc.mockResolvedValue({data:null,error:null});repo=new SupabaseAccountDataRepository({} as never,{} as never,{} as never,{user:()=>({id:actor})} as never);});
 it('cancels the owned renewal before the irreversible deletion RPC',async()=>{await repo.deleteOwnAccount('ELIMINAR MI CUENTA');expect(m.invoke).toHaveBeenCalledWith('mercadopago-subscription',{body:{action:'cancel',expectedUserId:'user-a'}});expect(m.invoke.mock.invocationCallOrder[0]).toBeLessThan(m.rpc.mock.invocationCallOrder[0]);});
 it('retains account and data when cancellation cannot be confirmed',async()=>{m.invoke.mockResolvedValue({data:null,error:{code:'NETWORK'}});await expect(repo.deleteOwnAccount('ELIMINAR MI CUENTA')).rejects.toThrow('Conservamos');expect(m.rpc).not.toHaveBeenCalled();});
 it('does not mistake test cancellation for a real subscription cancellation',async()=>{m.invoke.mockResolvedValue({data:{mode:'test',subscription:{status:'CANCELED'}},error:null});await expect(repo.deleteOwnAccount('ELIMINAR MI CUENTA')).rejects.toThrow('Conservamos');expect(m.rpc).not.toHaveBeenCalled();});
 it('supports servers before MP without changing the hardened account deletion',async()=>{m.read.mockResolvedValue({data:null,error:{code:'PGRST205'}});await repo.deleteOwnAccount('ELIMINAR MI CUENTA');expect(m.invoke).not.toHaveBeenCalled();expect(m.rpc).toHaveBeenCalledWith('delete_my_account_v2',{confirmation_text:'ELIMINAR MI CUENTA'});});
 it('stops on account switching before canceling or deleting another identity',async()=>{m.read.mockImplementation(async()=>{actor='user-b';return {data:{id:'old'},error:null};});await expect(repo.deleteOwnAccount('ELIMINAR MI CUENTA')).rejects.toThrow('cuenta');expect(m.invoke).not.toHaveBeenCalled();expect(m.rpc).not.toHaveBeenCalled();});
});
