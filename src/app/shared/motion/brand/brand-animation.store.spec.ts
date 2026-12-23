import '@angular/compiler';
import { DOCUMENT } from '@angular/common';
import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { BrandAnimationStore } from './brand-animation.store';
import { EMPTY_BRAND_FLAGS } from './brand-animation.policy';
describe('account-scoped local celebration flags',()=>{
  it('does not suppress another account levels and restores each account after relogin',()=>{
    const rows=new Map<string,string>();const storage={getItem:(key:string)=>rows.get(key)??null,setItem:(key:string,value:string)=>rows.set(key,value),removeItem:(key:string)=>rows.delete(key)};
    const injector=Injector.create({providers:[{provide:DOCUMENT,useValue:{defaultView:{localStorage:storage}}}]});
    const store=runInInjectionContext(injector,()=>new BrandAnimationStore());store.bindUser('a');store.write({...EMPTY_BRAND_FLAGS,levelLastCelebrated:50});store.bindUser('b');expect(store.read().levelLastCelebrated).toBeNull();store.write({...EMPTY_BRAND_FLAGS,levelLastCelebrated:2});store.bindUser(null);expect(store.read().levelLastCelebrated).toBeNull();store.bindUser('a');expect(store.read().levelLastCelebrated).toBe(50);store.clear();store.bindUser('b');expect(store.read().levelLastCelebrated).toBe(2);
  });
  it('survives unavailable browser storage',()=>{
    const injector=Injector.create({providers:[{provide:DOCUMENT,useValue:{get defaultView(){throw new Error('privacy');}}}]});const store=runInInjectionContext(injector,()=>new BrandAnimationStore());store.bindUser('a');store.write({...EMPTY_BRAND_FLAGS,levelLastCelebrated:8});expect(store.read().levelLastCelebrated).toBe(8);store.bindUser('b');expect(store.read().levelLastCelebrated).toBeNull();
  });
});
