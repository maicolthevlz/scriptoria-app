import type {ConsentPort} from './consent.port';
/** Do not return the provider promise to Angular bootstrap. */
export function startConsentAtLaunch(consent:Pick<ConsentPort,'gather'>):void{
 void consent.gather().catch(()=>{});
}
