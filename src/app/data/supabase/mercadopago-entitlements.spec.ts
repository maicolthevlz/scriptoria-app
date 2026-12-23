import {describe,it,expect,vi} from 'vitest';
vi.mock('../../core/services',()=>({supabase:{},logSupabaseError:vi.fn()}));
import {mergePaidSubscriptionStatus} from './supabase-entitlements.repository';
const now=Date.UTC(2026,9,1),end=Date.UTC(2026,10,1);
const paid={entitlement:'SUPPORTER_BADGE',source:'MERCADOPAGO',expires_at:new Date(end).toISOString()};
describe('Unified Premium status across providers',()=>{
 it('shows active Premium from verified MP rights even without a Play subscription row',()=>{expect(mergePaidSubscriptionStatus(null,[paid],now)).toEqual({status:'ACTIVE',currentPeriodEnd:end});});
 it('does not let an expired Play row hide a paid MP period',()=>{expect(mergePaidSubscriptionStatus({status:'EXPIRED',currentPeriodEnd:now-1},[paid],now)?.status).toBe('ACTIVE');});
 it('retains the longest valid paid period across providers',()=>{expect(mergePaidSubscriptionStatus({status:'CANCELED',currentPeriodEnd:end+1000},[paid],now)).toEqual({status:'ACTIVE',currentPeriodEnd:end+1000});});
 it('does not invent paid status from expired or indefinite hints',()=>{expect(mergePaidSubscriptionStatus(null,[{...paid,expires_at:null}],now)).toBeNull();expect(mergePaidSubscriptionStatus(null,[paid],end+1)).toBeNull();});
});
