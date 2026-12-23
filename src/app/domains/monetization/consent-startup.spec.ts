import {describe,it,expect,vi} from 'vitest';
import {startConsentAtLaunch} from './consent-startup';
describe('UMP startup stays independent of the app and manuscript bootstrap',()=>{
 it('returns immediately even if the provider never settles',()=>{
  const gather=vi.fn(()=>new Promise<never>(()=>{}));expect(startConsentAtLaunch({gather})).toBeUndefined();expect(gather).toHaveBeenCalledOnce();
 });
 it('contains an unexpected provider rejection',async()=>{
  const gather=vi.fn(async()=>{throw Error('native plugin unavailable');});expect(startConsentAtLaunch({gather})).toBeUndefined();await Promise.resolve();
 });
});
