import '@angular/compiler';
import {Injector,runInInjectionContext} from '@angular/core';
import {SwUpdate} from '@angular/service-worker';
import {Subject} from 'rxjs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {AppUpdateService} from './app-update.service';

describe('optional application update preserves the writing session',()=>{
 let events:Subject<unknown>,failures:Subject<unknown>,native:{isEnabled:boolean;versionUpdates:Subject<unknown>;unrecoverable:Subject<unknown>;activateUpdate:ReturnType<typeof vi.fn>;checkForUpdate:ReturnType<typeof vi.fn>},reload:ReturnType<typeof vi.fn>,service:AppUpdateService,destroy:()=>void;
 beforeEach(()=>{
  vi.useFakeTimers();events=new Subject();failures=new Subject();reload=vi.fn();
  vi.stubGlobal('location',{reload});
  native={isEnabled:true,versionUpdates:events,unrecoverable:failures,activateUpdate:vi.fn().mockResolvedValue(true),checkForUpdate:vi.fn().mockResolvedValue(false)};
  destroy=()=>{};
  const injector=Injector.create({providers:[{provide:SwUpdate,useValue:native}]});
  let alive=true;destroy=()=>{if(alive){alive=false;injector.destroy();}};
  service=runInInjectionContext(injector,()=>new AppUpdateService());
 });
 afterEach(()=>{destroy();vi.useRealTimers();vi.unstubAllGlobals();});
 const ready=(current='old',latest='new')=>events.next({type:'VERSION_READY',currentVersion:{hash:current},latestVersion:{hash:latest}});
 it('announces a downloaded version without activating or reloading beneath the editor',()=>{
  ready();expect(service.ready()).toBe(true);expect(native.activateUpdate).not.toHaveBeenCalled();expect(reload).not.toHaveBeenCalled();
  service.dismiss();expect(service.ready()).toBe(false);expect(reload).not.toHaveBeenCalled();
 });
 it('does not announce the identical build or reload on an unrecoverable worker event',()=>{
  ready('same','same');expect(service.ready()).toBe(false);
  failures.next({reason:'fixture'});expect(service.broken()).toBe(true);expect(reload).not.toHaveBeenCalled();
 });
 it('activates and reloads only when the author applies the update',async()=>{
  ready();await service.apply();expect(native.activateUpdate).toHaveBeenCalledTimes(1);expect(reload).toHaveBeenCalledTimes(1);
 });
 it('contains offline update-check failures and releases its periodic task',async()=>{
  native.checkForUpdate.mockRejectedValue(new Error('offline fixture'));
  await expect(service.check()).resolves.toBeUndefined();expect(reload).not.toHaveBeenCalled();
  vi.advanceTimersByTime(6*60*60*1000);expect(native.checkForUpdate).toHaveBeenCalledTimes(2);
  destroy();vi.advanceTimersByTime(6*60*60*1000);expect(native.checkForUpdate).toHaveBeenCalledTimes(2);
 });
});
