import { DestroyRef,Injector,runInInjectionContext } from '@angular/core';
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { SessionService } from '../../core/services';
import { GamificationRepository } from '../../data/repositories/gamification.repository';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import { ProgressionAccessService } from './progression-access.service';
const rpc=vi.fn();
function setup(){
 let user:{id:string}|null={id:'a'};let listener!:(value:typeof user)=>void;
 const injector=Injector.create({providers:[
  {provide:SessionService,useValue:{user:()=>user,onUserChange:(callback:typeof listener)=>{listener=callback;callback(user);return vi.fn();}}},
  {provide:DestroyRef,useValue:{onDestroy:vi.fn()}},{provide:LocalEcosystemTestService,useValue:{active:()=>false}},
  {provide:GamificationRepository,useValue:{getProgressionAccess:rpc}},
 ]});
 const service=runInInjectionContext(injector,()=>new ProgressionAccessService());
 return {service,change:(value:typeof user)=>{user=value;listener(user);}};
}
const snapshot=(userId='a')=>({userId,level:5,features:['NAMES','invented'],verifiedAt:'2026-10-11T21:00:00Z'});
beforeEach(()=>{rpc.mockReset().mockResolvedValue(snapshot());vi.stubGlobal('navigator',{onLine:true});});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('bounded progression access snapshot',()=>{
 it('uses central requirements and never infers ownership from a high client level',async()=>{rpc.mockResolvedValue({...snapshot(),level:50,features:[],requirements:{NAMES:'Completa 2 anuncios voluntarios verificados',invented:'Free'}});const {service}=setup();await service.refresh();expect(service.requirement('NAMES')).toContain('2 anuncios');expect(service.has('NAMES')).toBe(false);expect(service.snapshot()?.requirements?.['invented']).toBeUndefined();});
 it('keeps existing writing basics free without a remote snapshot, including offline',async()=>{vi.stubGlobal('navigator',{onLine:false});const {service,change}=setup();expect(service.has('FOCUS_MODE')).toBe(true);expect(service.has('SPRINT_ROOMS')).toBe(true);expect(service.has('OFFLINE_PROMPTS')).toBe(false);change(null);expect(service.has('FOCUS_MODE')).toBe(false);});
 it('forced post-mutation refresh supersedes an older in-flight snapshot',async()=>{let resolve!:(value:any)=>void;rpc.mockReturnValueOnce(new Promise(done=>resolve=done)).mockResolvedValue({...snapshot(),features:['NAMES','GEMINI']});const {service}=setup();const stale=service.refresh();await service.refresh(true);resolve(snapshot());await stale;expect(service.has('GEMINI')).toBe(true);});
 it('a purchased sound unlocks ambience without granting Gemini or other tools',async()=>{rpc.mockResolvedValue({...snapshot(),features:[],sounds:['rain','invented']});const {service}=setup();await service.refresh();expect(service.has('AMBIENCE')).toBe(true);expect(service.hasSound('rain')).toBe(true);expect(service.hasSound('fire')).toBe(false);expect(service.has('GEMINI')).toBe(false);});
 it('a cold offline reload can consume an advisory repository snapshot',async()=>{vi.stubGlobal('navigator',{onLine:false});rpc.mockResolvedValue({...snapshot(),offline:true});const {service}=setup();await service.refresh();expect(service.has('NAMES')).toBe(true);expect(service.error()).toContain('parcial');});
 it('loads only on demand and trusts ownership, not a client level',async()=>{const {service}=setup();expect(rpc).not.toHaveBeenCalled();expect(service.has('NAMES')).toBe(false);await service.refresh();expect(service.has('NAMES')).toBe(true);expect(service.has('GEMINI')).toBe(false);expect(service.snapshot()?.features).toEqual(['NAMES']);});
 it('clears every unlock on account switch/logout',async()=>{const {service,change}=setup();await service.refresh();change({id:'b'});expect(service.has('NAMES')).toBe(false);expect(service.snapshot()).toBeNull();change(null);await service.refresh();expect(service.snapshot()).toBeNull();});
 it('rejects cross-account server data',async()=>{rpc.mockResolvedValue(snapshot('b'));const {service}=setup();await service.refresh();expect(service.snapshot()).toBeNull();expect(service.error()).not.toBe('');});
 it('does not reuse late responses after changing accounts',async()=>{
  let resolve!:(value:any)=>void;const pending=new Promise<any>(done=>resolve=done);
  rpc.mockReturnValueOnce(pending).mockResolvedValue(snapshot('b'));
  const {service,change}=setup();const first=service.refresh();change({id:'b'});await service.refresh();resolve(snapshot());await first;expect(service.snapshot()?.userId).toBe('b');
 });
 it('retains only same-account verified access offline, then refreshes',async()=>{const {service}=setup();await service.refresh();vi.stubGlobal('navigator',{onLine:false});await service.refresh();expect(service.has('NAMES')).toBe(true);expect(service.error()).toContain('parcial');expect(rpc).toHaveBeenCalledTimes(1);vi.stubGlobal('navigator',{onLine:true});await service.refresh();expect(rpc).toHaveBeenCalledTimes(2);expect(service.error()).toBe('');});
 it('coalesces concurrent access reads',async()=>{let resolve!:(value:any)=>void;const pending=new Promise<any>(done=>resolve=done);rpc.mockReturnValue(pending);const {service}=setup();const first=service.refresh();await service.refresh();resolve(snapshot());await first;expect(rpc).toHaveBeenCalledTimes(1);});
});
