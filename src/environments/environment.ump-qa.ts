// Dedicated QA only: real publisher App ID in the manifest, demo creatives.
// Emulator UMP test geography uses Google's official debug API.
import {environment as base} from './environment.staging';
import type {AppEnvironment} from './environment.interface';
export const environment:AppEnvironment={...base,production:false,adMob:{mode:'TEST',consentDebug:{geography:'EEA',testDeviceIds:[]}}};
