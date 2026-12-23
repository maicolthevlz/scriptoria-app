import {describe,expect,it} from 'vitest';
import type {Session} from '@supabase/supabase-js';
import {normalizeAuthCode,safeAuthError,sessionNeedsMfa} from './auth-policy';
describe('Auth presentation policy (not server authorization)',()=>{
 it('pastes six digits without spaces/hyphens',()=>{expect(normalizeAuthCode('12 3-456 78')).toBe('123456');expect(normalizeAuthCode('abc')).toBe('');});
 it('does not enumerate identities or disclose upstream secrets',()=>{expect(safeAuthError({message:'User fixture@example.invalid not found; bearer SECRET'})).toBe(safeAuthError({message:'Invalid credentials'}));expect(safeAuthError({status:429})).toContain('Espera');expect(safeAuthError({code:'otp_expired'})).toContain('expirado');});
 it('routes verified-factor sessions through MFA unless AAL2',()=>{const value={access_token:'h.'+btoa(JSON.stringify({aal:'aal1'}))+'.s',user:{factors:[{status:'verified'}]}} as Session;expect(sessionNeedsMfa(value)).toBe(true);value.access_token='h.'+btoa(JSON.stringify({aal:'aal2'}))+'.s';expect(sessionNeedsMfa(value)).toBe(false);value.access_token='broken';expect(sessionNeedsMfa(value)).toBe(true);});
 it('preserves legacy non-MFA accounts and ignores editable metadata claims',()=>{expect(sessionNeedsMfa(null)).toBe(false);expect(sessionNeedsMfa({user:{factors:[],user_metadata:{aal:'aal2'}}} as unknown as Session)).toBe(false);});
});
