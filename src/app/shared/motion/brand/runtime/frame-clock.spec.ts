import '@angular/compiler';
import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { FrameClock } from './frame-clock';

function setup() {
  let time=0,hidden=false,id=0;
  let visibility!:()=>void;
  const callbacks=new Map<number,FrameRequestCallback>();
  const document={get hidden(){return hidden;},defaultView:{performance:{now:()=>time},requestAnimationFrame:(cb:FrameRequestCallback)=>{callbacks.set(++id,cb);return id;},cancelAnimationFrame:(key:number)=>callbacks.delete(key)},addEventListener:(_name:string,cb:()=>void)=>visibility=cb,removeEventListener:vi.fn()};
  const injector=Injector.create({providers:[{provide:DOCUMENT,useValue:document},{provide:DestroyRef,useValue:{onDestroy:vi.fn()}}]});
  const clock=runInInjectionContext(injector,()=>new FrameClock());
  return {clock,callbacks,tick:(ms:number)=>{time=ms;const entries=[...callbacks.entries()];callbacks.clear();entries.forEach(([,cb])=>cb(ms));},visibility:(value:boolean)=>{hidden=value;visibility();}};
}
describe('brand frame clock',()=>{
  it('resumes a seal after returning to the tab even without an onDone callback',()=>{
    const {clock,tick,visibility,callbacks}=setup();clock.start(2.8);tick(1000);expect(clock.T()).toBe(1);visibility(true);expect(callbacks.size).toBe(0);tick(10000);visibility(false);tick(11000);expect(clock.T()).toBe(2);tick(12000);expect(clock.T()).toBe(2.8);expect(callbacks.size).toBe(0);
  });
  it('does not resurrect a cancelled animation after a visibility change',()=>{
    const {clock,visibility,callbacks}=setup();clock.start(3);clock.stop();visibility(true);visibility(false);expect(callbacks.size).toBe(0);
  });
  it('completes only once and cancels a superseded callback',()=>{
    const {clock,tick}=setup();const stale=vi.fn(),current=vi.fn();clock.start(3,stale);clock.start(1,current);tick(2000);tick(4000);expect(stale).not.toHaveBeenCalled();expect(current).toHaveBeenCalledTimes(1);
  });
});
