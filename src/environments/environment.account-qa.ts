import {environment as base} from './environment.production';
import type {AppEnvironment} from './environment.interface';
/** Private DEBUG APK: real accounts, production authorization and no sandbox grants.
 * Google demo creatives are enforced at the patched native DEBUG boundary.
 * This environment must never be signed/published as a release. */
export const environment:AppEnvironment={...base,production:true,distributionChannel:'PRODUCTION_PREVIEW',oneSignal:{appId:''},adMob:{...base.adMob!,testDeviceIds:[]}};
