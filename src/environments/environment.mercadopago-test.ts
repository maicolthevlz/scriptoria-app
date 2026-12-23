import {environment as base} from './environment.production';
import type {AppEnvironment} from './environment.interface';
/** Opt-in preview only, production accounts + server-enforced test subscriptions.
 * Requires explicit permission to deploy functions/migration to that backend.
 * Never publish this as a Google Play build. Contains NO payment credentials. */
export const environment:AppEnvironment={...base,production:true,distributionChannel:'PRODUCTION_PREVIEW',
 mercadoPago:{enabled:true,directAndroid:true},oneSignal:{appId:''}};
