import {afterEach,describe,expect,it,vi} from 'vitest';
import {DestroyRef,Injector,runInInjectionContext} from '@angular/core';
import type {AuthChangeEvent,Session} from '@supabase/supabase-js';
import {SessionService,supabase} from './services';

const uid='dbd00000-0000-4000-8000-000000000001';
function session(id:string,userId=uid):Session{
 const payload=btoa(JSON.stringify({sub:userId,session_id:id,aal:'aal1'}));
 return {access_token:'e30.'+payload+'.fixture',refresh_token:'fixture',expires_at:4102444800,expires_in:3600,token_type:'bearer',
 user:{id:userId,last_sign_in_at:'2026-11-01T00:00:00Z',factors:[]}} as unknown as Session;
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function boot(stored:Session,storage=new Map<string,string>()){
 vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify(stored)});
 vi.stubGlobal('sessionStorage',{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)});
 let changed!:(event:AuthChangeEvent,value:Session|null)=>void;
 vi.spyOn(supabase.auth,'onAuthStateChange').mockImplementation(callback=>{changed=callback as typeof changed;return{data:{subscription:{unsubscribe:vi.fn()}}} as never;});
 const injector=Injector.create({providers:[{provide:DestroyRef,useValue:{onDestroy:vi.fn()}}]});
 return {service:runInInjectionContext(injector,()=>new SessionService()),changed,storage};
}
describe('password recovery bound to the same SDK session',()=>{
 it('survives SIGNED_IN on reload and token refresh without authorizing a new session',()=>{
  const old=session('original'),a=boot(old);
  a.changed('PASSWORD_RECOVERY',old);expect(a.service.recoveryMode()).toBe(true);
  a.changed('SIGNED_IN',old);expect(a.service.recoveryMode()).toBe(true);
  a.changed('TOKEN_REFRESHED',{...old,access_token:old.access_token+'.renewed'});expect(a.service.recoveryMode()).toBe(true);
  const b=boot(old,a.storage);b.changed('INITIAL_SESSION',old);b.changed('SIGNED_IN',old);
  expect(b.service.recoveryMode()).toBe(true);expect(b.service.localAuthState()).toBe('AUTHENTICATED_CACHED');
 });
 it('rejects another session for the same user even when last_sign_in_at is identical',()=>{
  const a=boot(session('old'));a.changed('PASSWORD_RECOVERY',session('old'));
  a.changed('SIGNED_IN',session('new'));expect(a.service.recoveryMode()).toBe(false);
 });
 it('clears the previous account marker and does not transfer recovery on account switch',()=>{
  const a=boot(session('old'));a.changed('PASSWORD_RECOVERY',session('old'));
  a.changed('SIGNED_IN',session('other','dbd00000-0000-4000-8000-000000000002'));
  expect(a.service.recoveryMode()).toBe(false);expect(a.storage.has('scriptoria.auth.recovery.'+uid)).toBe(false);
 });
 it('clears recovery on signout and after successfully finishing the flow',()=>{
  const old=session('old'),a=boot(old);a.changed('PASSWORD_RECOVERY',old);a.service.finishRecovery();
  a.changed('SIGNED_IN',old);expect(a.service.recoveryMode()).toBe(false);
  a.changed('PASSWORD_RECOVERY',old);a.changed('SIGNED_OUT',null);
  expect(a.storage.size).toBe(0);expect(a.service.user()).toBeNull();
 });
 it('does not trust a legacy timestamp, malformed JWT or inaccessible storage',()=>{
  const old=session('old'),a=boot(old,new Map([['scriptoria.auth.recovery.'+uid,old.user.last_sign_in_at!]]));
  expect(a.service.recoveryMode()).toBe(false);
  a.changed('PASSWORD_RECOVERY',old);a.changed('SIGNED_IN',{...old,access_token:'malformed'});
  expect(a.service.recoveryMode()).toBe(false);
  vi.stubGlobal('sessionStorage',{getItem:()=>{throw Error('unavailable');}});
  a.changed('SIGNED_IN',old);expect(a.service.recoveryMode()).toBe(false);
 });
});
