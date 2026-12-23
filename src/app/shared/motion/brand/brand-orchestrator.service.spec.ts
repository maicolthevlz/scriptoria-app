import '@angular/compiler';
import { DOCUMENT } from '@angular/common';
import { Injector, runInInjectionContext } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../../core/services';
import { SoundService } from '../../sound/sound.service';
import { BrandAnimationStore } from './brand-animation.store';
import { BrandOrchestratorService } from './brand-orchestrator.service';
import { EMPTY_BRAND_FLAGS } from './brand-animation.policy';

function setup(rendererReady=true) {
  let hidden = false;
  let listener!: (user: {id:string} | null) => void;
  let onVisibility!: () => void;
  let flags = {...EMPTY_BRAND_FLAGS};
  const store = {read:()=>flags,write:vi.fn(value=>flags=value),bindUser:vi.fn(()=>flags={...EMPTY_BRAND_FLAGS})};
  const sound = {play:vi.fn()};
  const document = {get hidden(){return hidden;},addEventListener:vi.fn((_name,cb)=>onVisibility=cb),removeEventListener:vi.fn()};
  const injector = Injector.create({providers:[
    {provide:DOCUMENT,useValue:document},
    {provide:SessionService,useValue:{onUserChange:(cb:typeof listener)=>{listener=cb;cb({id:'a'});return vi.fn();}}},
    {provide:BrandAnimationStore,useValue:store},{provide:SoundService,useValue:sound},
  ]});
  const service = runInInjectionContext(injector,()=>new BrandOrchestratorService());
  if(rendererReady)service.rendererMounted();
  return {service,store,sound,document,change: (user:{id:string}|null)=>listener(user),destroy:()=>injector.destroy(),visibility:(value:boolean)=>{hidden=value;onVisibility();}};
}
describe('real brand scheduler with confirmed progression',()=>{
  it('does not consume queued celebrations while the lazy renderer loads',()=>{
    vi.useFakeTimers();const {service,store,sound}=setup(false);service.openApp();service.levelChanged(15);
    vi.advanceTimersByTime(20000);expect(service.playing()).toBe('FIRST_TIME');expect(store.write).not.toHaveBeenCalled();expect(sound.play).not.toHaveBeenCalled();
    service.rendererMounted();vi.advanceTimersByTime(6000);expect(service.playing()).toBe('LEVEL_UP');expect(service.value()).toBe(15);vi.advanceTimersByTime(2800);expect(store.read().levelLastCelebrated).toBe(15);
  });
  beforeEach(()=>vi.useFakeTimers());afterEach(()=>vi.useRealTimers());
  it('retains a queued level against achievements, session end and legendary notifications',()=>{
    const {service,store}=setup();service.openApp();service.levelChanged(16);service.achievementUnlocked('achievement');service.sessionFinished();service.legendaryWriterReached();
    expect(service.value()).toBe(0);vi.advanceTimersByTime(6000);
    expect(service.playing()).toBe('LEVEL_UP');expect(service.value()).toBe(16);
    vi.advanceTimersByTime(2800);expect(store.read().levelLastCelebrated).toBe(16);expect(service.playing()).toBeNull();
  });
  it('does not overwrite an active level with an achievement payload',()=>{
    const {service,store}=setup();service.levelChanged(20);service.achievementUnlocked('complete');
    expect(service.value()).toBe(20);expect(service.achievementKey()).toBeNull();vi.advanceTimersByTime(2800);
    expect(store.read().levelLastCelebrated).toBe(20);expect(service.playing()).toBe('ACHIEVEMENT_UNLOCK');expect(service.achievementKey()).toBe('complete');
  });
  it('coalesces consecutive queued level jumps without losing their last level',()=>{
    const {service}=setup();service.openApp();service.levelChanged(8);service.levelChanged(16);vi.advanceTimersByTime(6000);expect(service.value()).toBe(16);
    service.levelChanged(18);expect(service.value()).toBe(18);vi.advanceTimersByTime(2800);expect(service.playing()).toBeNull();
  });
  it('allows dismissal of a pending seal without suppressing other future levels',()=>{
    const {service}=setup();service.openApp();service.levelChanged(8);service.dismissLevelUp();vi.advanceTimersByTime(6000);expect(service.playing()).toBeNull();service.levelChanged(9);expect(service.playing()).toBe('LEVEL_UP');
  });
  it('pauses while hidden and resumes without losing the level',()=>{
    const {service,visibility}=setup();service.levelChanged(10);vi.advanceTimersByTime(800);visibility(true);vi.advanceTimersByTime(10000);expect(service.playing()).toBe('LEVEL_UP');visibility(false);vi.advanceTimersByTime(2000);expect(service.playing()).toBeNull();
  });
  it('cancels pending animations on logout/account change without writing another account flags',()=>{
    const {service,change,store}=setup();service.openApp();service.levelChanged(50);change({id:'b'});vi.advanceTimersByTime(10000);expect(service.playing()).toBeNull();expect(store.write).not.toHaveBeenCalled();service.levelChanged(2);expect(service.playing()).toBe('LEVEL_UP');change(null);expect(service.playing()).toBeNull();
  });
  it('releases the visibility handler and timer when destroyed',()=>{
    const {service,destroy,document,store}=setup();service.levelChanged(10);destroy();vi.advanceTimersByTime(10000);expect(store.write).not.toHaveBeenCalled();expect(document.removeEventListener).toHaveBeenCalled();
  });
});
