import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {AdMobConsentAdapter} from './admob-consent.adapter';
const sdk=vi.hoisted(()=>({available:vi.fn(()=>true),requestConsentInfo:vi.fn(),showConsentForm:vi.fn(),showPrivacyOptionsForm:vi.fn()}));
const config=vi.hoisted(()=>({production:false,adMob:{consentDebug:undefined as undefined|{geography:'EEA'|'NOT_EEA';testDeviceIds:string[]}}}));
vi.mock('./admob.plugin',()=>({AdMobPlugin:sdk,adMobAvailable:sdk.available}));
vi.mock('../../../environments/environment',()=>({environment:config}));
const obtained={status:'OBTAINED',canRequestAds:true,privacyOptionsRequirementStatus:'REQUIRED'};
beforeEach(()=>{vi.clearAllMocks();sdk.available.mockReturnValue(true);sdk.requestConsentInfo.mockResolvedValue(obtained);sdk.showConsentForm.mockResolvedValue(obtained);sdk.showPrivacyOptionsForm.mockResolvedValue(undefined);config.production=false;config.adMob.consentDebug=undefined;});
afterEach(()=>vi.useRealTimers());
describe('installed AdMob 7.2 UMP contract (native SDK mocked; no impressions)',()=>{
 it('collects the required GDPR form once and uses its official permission boolean',async()=>{
  sdk.requestConsentInfo.mockResolvedValueOnce({status:'REQUIRED',canRequestAds:false,isConsentFormAvailable:true});const adapter=new AdMobConsentAdapter();
  await Promise.all([adapter.gather(),adapter.gather(),adapter.gather()]);expect(sdk.requestConsentInfo).toHaveBeenCalledOnce();expect(sdk.showConsentForm).toHaveBeenCalledOnce();expect(adapter.canRequestAds()).toBe(true);expect(adapter.privacyOptionsRequired()).toBe(true);
 });
 it.each([true,false])('honors canRequestAds=%s after the user closes the official form, without inventing acceptance',async allowed=>{
  sdk.requestConsentInfo.mockResolvedValueOnce({status:'REQUIRED',canRequestAds:false,isConsentFormAvailable:true});sdk.showConsentForm.mockResolvedValueOnce({...obtained,canRequestAds:allowed});const adapter=new AdMobConsentAdapter();await adapter.gather();expect(adapter.canRequestAds()).toBe(allowed);
 });
 it('does not show a GDPR form outside its required region',async()=>{
  sdk.requestConsentInfo.mockResolvedValueOnce({status:'NOT_REQUIRED',canRequestAds:true,privacyOptionsRequirementStatus:'NOT_REQUIRED'});const adapter=new AdMobConsentAdapter();await adapter.gather();expect(sdk.showConsentForm).not.toHaveBeenCalled();expect(adapter.canRequestAds()).toBe(true);expect(adapter.privacyOptionsRequired()).toBe(false);
 });
 it('shares a successful launch check and updates again for a new app instance',async()=>{
  const first=new AdMobConsentAdapter();await first.gather();await first.gather();expect(sdk.requestConsentInfo).toHaveBeenCalledOnce();await new AdMobConsentAdapter().gather();expect(sdk.requestConsentInfo).toHaveBeenCalledTimes(2);
 });
 it('contains offline failure and permits an explicit retry without cached manual consent',async()=>{
  sdk.requestConsentInfo.mockRejectedValueOnce(Error('network failed private-response'));const adapter=new AdMobConsentAdapter();await expect(adapter.gather()).resolves.toMatchObject({canRequestAds:false});expect(adapter.canRequestAds()).toBe(false);expect(adapter.error()).not.toContain('private-response');await adapter.gather();expect(adapter.canRequestAds()).toBe(true);
 });
 it('does not infer permission when the plugin response omits canRequestAds',async()=>{
  sdk.requestConsentInfo.mockResolvedValueOnce({status:'OBTAINED'});const adapter=new AdMobConsentAdapter();await adapter.gather();expect(adapter.canRequestAds()).toBe(false);
 });
 it('uses the official privacy-options API then re-reads permission after preferences change',async()=>{
  const adapter=new AdMobConsentAdapter();await adapter.gather();sdk.requestConsentInfo.mockResolvedValueOnce({...obtained,canRequestAds:false});await adapter.showPrivacyOptions();expect(sdk.showPrivacyOptionsForm).toHaveBeenCalledOnce();expect(sdk.requestConsentInfo).toHaveBeenCalledTimes(2);expect(adapter.canRequestAds()).toBe(false);
 });
 it('does not report a fake preferences success when the provider fails',async()=>{
  const adapter=new AdMobConsentAdapter();await adapter.gather();sdk.showPrivacyOptionsForm.mockRejectedValueOnce(Error('network'));await expect(adapter.showPrivacyOptions()).rejects.toThrow();expect(adapter.canRequestAds()).toBe(false);expect(adapter.error()).toBeTruthy();
 });
 it('does not open privacy forms when UMP says the entry point is not required',async()=>{
  sdk.requestConsentInfo.mockResolvedValueOnce({...obtained,privacyOptionsRequirementStatus:'NOT_REQUIRED'});const adapter=new AdMobConsentAdapter();await adapter.gather();await expect(adapter.showPrivacyOptions()).rejects.toThrow('no requiere');expect(sdk.showPrivacyOptionsForm).not.toHaveBeenCalled();
 });
 it('blocks ad requests while the privacy form is open and prevents duplicate forms',async()=>{
  const adapter=new AdMobConsentAdapter();await adapter.gather();let close!:()=>void;sdk.showPrivacyOptionsForm.mockImplementationOnce(()=>new Promise<void>(resolve=>{close=resolve;}));const opened=adapter.showPrivacyOptions();expect(adapter.canRequestAds()).toBe(false);await expect(adapter.showPrivacyOptions()).rejects.toThrow('en curso');expect(sdk.showPrivacyOptionsForm).toHaveBeenCalledOnce();close();await opened;expect(adapter.canRequestAds()).toBe(true);
 });
 it('passes official test geography and registered device hashes only in QA',async()=>{
  config.adMob.consentDebug={geography:'EEA',testDeviceIds:['official-test-device-hash']};await new AdMobConsentAdapter().gather();expect(sdk.requestConsentInfo).toHaveBeenCalledWith({debugGeography:1,testDeviceIdentifiers:['official-test-device-hash']});config.production=true;sdk.requestConsentInfo.mockClear();await new AdMobConsentAdapter().gather();expect(sdk.requestConsentInfo).toHaveBeenCalledWith(undefined);
 });
 it('contains a stalled SDK update without leaving an app-start dependency pending',async()=>{
  vi.useFakeTimers();sdk.requestConsentInfo.mockImplementationOnce(()=>new Promise(()=>{}));const adapter=new AdMobConsentAdapter(),pending=adapter.gather();await vi.advanceTimersByTimeAsync(10001);await pending;expect(adapter.canRequestAds()).toBe(false);expect(adapter.busy()).toBe(false);expect(vi.getTimerCount()).toBe(0);
  const retry=adapter.gather();await vi.advanceTimersByTimeAsync(10001);await retry;expect(sdk.requestConsentInfo).toHaveBeenCalledOnce();
 });
 it('does not call mobile consent APIs on web or an unsupported installation',async()=>{
  sdk.available.mockReturnValueOnce(false);const adapter=new AdMobConsentAdapter();await adapter.gather();expect(sdk.requestConsentInfo).not.toHaveBeenCalled();expect(adapter.canRequestAds()).toBe(false);
 });
});
