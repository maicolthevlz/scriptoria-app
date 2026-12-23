import '@angular/compiler';
import {Injector,runInInjectionContext,signal} from '@angular/core';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {OfflineProfileCache,profileReadWithin} from './offline-profile-cache';
import {OfflineLibraryStore} from '../offline/offline-library.store';
import {GamificationService} from './gamification.service';
import {ClientReadCacheService} from '../../core/client-read-cache.service';
import type {LibraryEntry} from '../offline/offline-library';
import type {GamificationDashboard} from './gamification.models';
function setup(){
 const rows=new Map<string,LibraryEntry>();
 const store={get:vi.fn(async(owner:string,kind:string,id:string)=>structuredClone(rows.get(`${owner}:${kind}:${id}`)??null)),put:vi.fn(async(entries:LibraryEntry[])=>{for(const entry of entries)rows.set(entry.key,structuredClone(entry));})};
 const cache=()=>runInInjectionContext(Injector.create({providers:[{provide:OfflineLibraryStore,useValue:store}]}),()=>new OfflineProfileCache());
 let actor='a';const repository={getDashboard:vi.fn(async()=>dashboard(actor)),getProfileIdentity:vi.fn(async()=>({displayName:'Escritora',avatarUrl:null}))};
 function service(){const service=Object.create(GamificationService.prototype) as GamificationService;Object.assign(service,{session:{user:()=>({id:actor})},repository,cache:new ClientReadCacheService(),injector:{get:()=>cache()},loading:signal(false),error:signal(null),dashboard:signal(null),userGamification:signal(null),userStats:signal(null),profileIdentity:signal(null),profileStale:signal(false),profileSavedAt:signal(null),titles:signal([]),userTitles:signal([])});return service;}
 return {rows,store,cache,service,repository,actor:(id:string)=>{actor=id;}};
}
function dashboard(owner:string):GamificationDashboard{return {userGamification:{userId:owner,totalXp:132,level:2},userStats:{userId:owner,totalWords:40},rank:{name:'Autor'},levelInfo:{level:2},streakInfo:{daily:2},legendaryProgress:{},recentAchievements:[],nextGoals:[],progression:{goals:{},weekly:{},records:{},activityDays:[],xpHistory:[],rewards:{definitions:[],unlocked:[],equipped:{userId:owner}}}} as unknown as GamificationDashboard;}
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe('profile snapshots on the existing account-partitioned offline store',()=>{
 it('survives a fresh service instance and opens offline without any repository call',async()=>{
  const f=setup();vi.stubGlobal('navigator',{onLine:true});await f.service().loadDashboard();await f.service().loadProfileIdentity();
  vi.stubGlobal('navigator',{onLine:false});f.repository.getDashboard.mockClear();f.repository.getProfileIdentity.mockClear();
  const reopened=f.service();await reopened.loadDashboard();await reopened.loadProfileIdentity();
  expect(reopened.dashboard()?.userGamification.totalXp).toBe(132);expect(reopened.profileIdentity()?.displayName).toBe('Escritora');expect(reopened.profileStale()).toBe(true);expect(reopened.loading()).toBe(false);expect(reopened.error()).toBeNull();
  expect(f.repository.getDashboard).not.toHaveBeenCalled();expect(f.repository.getProfileIdentity).not.toHaveBeenCalled();
 });
 it('does not show another account dashboard or identity after a switch',async()=>{
  const f=setup();await f.cache().write('a','dashboard',dashboard('a'));await f.cache().write('a','identity',{displayName:'Private A',avatarUrl:null});f.actor('b');vi.stubGlobal('navigator',{onLine:false});
  const service=f.service();await service.loadDashboard();await service.loadProfileIdentity();expect(service.dashboard()).toBeNull();expect(service.profileIdentity()).toBeNull();expect(service.loading()).toBe(false);
 });
 it('preserves cached identity and dashboard when background refresh fails',async()=>{
  const f=setup();await f.cache().write('a','dashboard',dashboard('a'));await f.cache().write('a','identity',{displayName:'Saved',avatarUrl:null});f.repository.getDashboard.mockRejectedValue(Error('network'));f.repository.getProfileIdentity.mockRejectedValue(Error('network'));vi.stubGlobal('navigator',{onLine:true});
  const service=f.service();await service.loadDashboard({force:true});await service.loadProfileIdentity({force:true});expect(service.dashboard()?.userGamification.totalXp).toBe(132);expect(service.profileIdentity()?.displayName).toBe('Saved');expect(service.profileStale()).toBe(true);expect(service.error()).toBeNull();
 });
 it('does not fabricate progression when no snapshot exists offline',async()=>{
  const f=setup();vi.stubGlobal('navigator',{onLine:false});const service=f.service();await service.loadDashboard();expect(service.dashboard()).toBeNull();expect(service.error()).toBeNull();expect(service.loading()).toBe(false);
 });
 it('ignores malformed, wrong-owner and incompatible snapshots without deleting originals',async()=>{
  const f=setup();await f.cache().write('a','dashboard',dashboard('a'));const key='a:ACCOUNT_PROFILE:dashboard',entry=f.rows.get(key)!;
  for(const payload of [{version:2,value:dashboard('a')},{version:1,value:dashboard('b')},{version:1,value:{}}]){f.rows.set(key,{...entry,payload});expect(await f.cache().read('a','dashboard')).toBeNull();expect(f.rows.has(key)).toBe(true);}
 });
 it('keeps an online read usable when writing its disposable snapshot fails',async()=>{
  const f=setup();vi.stubGlobal('navigator',{onLine:true});f.store.put.mockRejectedValue(Error('quota'));const service=f.service();await service.loadDashboard();expect(service.dashboard()?.userGamification.totalXp).toBe(132);expect(service.error()).toBeNull();
 });
 it('does not publish a late response belonging to the previous account',async()=>{
  const f=setup();vi.stubGlobal('navigator',{onLine:true});let finish!:(value:GamificationDashboard)=>void;f.repository.getDashboard.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const service=f.service(),pending=service.loadDashboard();await vi.waitFor(()=>expect(f.repository.getDashboard).toHaveBeenCalled());f.actor('b');finish(dashboard('a'));await pending;expect(service.dashboard()).toBeNull();expect(f.rows.has('b:ACCOUNT_PROFILE:dashboard')).toBe(false);
 });
 it('bounds a never-settling read rather than leaving a permanent loading state',async()=>{
  vi.useFakeTimers();const pending=profileReadWithin(new Promise(()=>{}),100);const check=expect(pending).rejects.toThrow('timed out');await vi.advanceTimersByTimeAsync(101);await check;expect(vi.getTimerCount()).toBe(0);
 });
 it('does not leave the profile loading forever if the native bridge stops responding',async()=>{
  const f=setup();vi.stubGlobal('navigator',{onLine:false});vi.useFakeTimers();f.store.get.mockImplementation(()=>new Promise(()=>{}));const service=f.service();const pending=service.loadDashboard();
  await vi.advanceTimersByTimeAsync(2100);await pending;expect(service.dashboard()).toBeNull();expect(service.loading()).toBe(false);expect(vi.getTimerCount()).toBe(0);
 });
});
