import '@angular/compiler';
import {Injector,runInInjectionContext} from '@angular/core';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {SessionService} from '../../core/services';
import {AdSessionManager,naturalAdTransition,GENERAL_AD_COOLDOWN,FULLSCREEN_COOLDOWN} from './ad-session-manager.service';
import {enterAdCriticalFlow} from './ad-critical-flow';
vi.mock('../../core/services',()=>({SessionService:class{}}));
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
function setup(){const values=new Map<string,string>();let actor='a';vi.stubGlobal('location',{pathname:'/home'});vi.stubGlobal('document',{visibilityState:'visible',querySelector:()=>null});vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)});return {manager:runInInjectionContext(Injector.create({providers:[{provide:SessionService,useValue:{user:()=>({id:actor})}}]}),()=>new AdSessionManager()),switchAccount:(id:string)=>actor=id,values};}
describe('fullscreen coordination',()=>{
 it.each(['/projects/p/documents/d/write','/auth/login','/projects/p/settings','/compiler','/musa','/projects/new'])('never opens automatically in critical route %s',path=>expect(naturalAdTransition(path)).toBe(false));
 it('persists the general cap over service recreation and isolates accounts',async()=>{
  const {manager,values,switchAccount}=setup();expect(manager.canShowFullscreenAd()).toBe(true);expect(await manager.automatic(async()=>true)).toBe(true);
  expect(manager.canShowFullscreenAd(Date.now()+GENERAL_AD_COOLDOWN-1000)).toBe(false);
  const another=runInInjectionContext(Injector.create({providers:[{provide:SessionService,useValue:{user:()=>({id:'a'})}}]}),()=>new AdSessionManager());expect(another.canShowFullscreenAd()).toBe(false);
  switchAccount('b');expect(manager.canShowFullscreenAd(Date.now()+FULLSCREEN_COOLDOWN+1)).toBe(true);expect(values.size).toBe(1);
 });
 it('never chains automatic fullscreen after a rewarded attempt',async()=>{const {manager}=setup();await manager.rewarded(async()=>false,false);expect(manager.canShowFullscreenAd()).toBe(false);expect(manager.canShowFullscreenAd(Date.now()+FULLSCREEN_COOLDOWN+1)).toBe(true);});
 it('serializes explicit rewarded and automatic fullscreen',async()=>{const {manager}=setup();let finish!:(v:boolean)=>void;const task=manager.rewarded(()=>new Promise<boolean>(done=>finish=done),false);const auto=vi.fn(async()=>true);expect(await manager.automatic(auto)).toBe(false);expect(auto).not.toHaveBeenCalled();finish(true);await task;});
 it('blocks while saving/uploading/syncing, then releases on completion',()=>{const {manager}=setup();const leave=manager.enterCritical();expect(manager.canShowFullscreenAd()).toBe(false);leave();leave();expect(manager.canShowFullscreenAd()).toBe(true);});
 it('sees a critical operation that started before the coordinator was created',()=>{const leave=enterAdCriticalFlow();try{const {manager}=setup();expect(manager.canShowFullscreenAd()).toBe(false);}finally{leave();}const {manager}=setup();expect(manager.canShowFullscreenAd()).toBe(true);});
});
