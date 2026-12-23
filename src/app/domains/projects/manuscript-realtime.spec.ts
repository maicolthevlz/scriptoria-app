import '@angular/compiler';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {ManuscriptCollaborationRepository} from '../../data/repositories/manuscript-collaboration.repository';
import {SessionService} from '../../core/services';
import {ProjectReadInvalidationService} from '../../data/project-read-invalidation.service';
const api=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),channel:vi.fn(),removeChannel:vi.fn()}));
vi.mock('../../core/services',()=>({SessionService:class {},supabase:api}));
const deferred=<T>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>resolve=r);return {resolve,promise};};
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
let uid:string|null,hidden:boolean,account:(user:{id:string}|null)=>void;
let status:(value:string)=>void,event:(payload:{new:Record<string,unknown>})=>void;
let win:EventTarget,doc:EventTarget,stop:()=>void;
const changed=vi.fn(),role=vi.fn(),unavailable=vi.fn(),detach=vi.fn(),read=vi.fn();
function start(){
 const sessions={user:()=>uid?{id:uid}:null,onUserChange:(callback:typeof account)=>{account=callback;return detach;}};
 const repo=new ManuscriptCollaborationRepository(sessions as unknown as SessionService,{} as ProjectReadInvalidationService);
 stop=repo.watch('project','chapter',changed,role,unavailable);return stop;
}
const update=(version:unknown,project_id='project')=>event({new:{version,project_id}});
beforeEach(()=>{
 vi.useFakeTimers();vi.clearAllMocks();uid='editor';hidden=false;
 win=new EventTarget();doc=new EventTarget();Object.defineProperty(doc,'hidden',{get:()=>hidden});
 vi.stubGlobal('window',win);vi.stubGlobal('document',doc);
 api.rpc.mockResolvedValue({data:'EDITOR',error:null});read.mockResolvedValue({data:{version:1},error:null});
 const query={eq:vi.fn().mockReturnThis(),maybeSingle:read};api.from.mockReturnValue({select:()=>query});
 const channel={on:vi.fn().mockImplementation((_name,_filter,callback)=>{event=callback;return channel;}),subscribe:vi.fn().mockImplementation(callback=>{status=callback;return channel;})};
 api.channel.mockReturnValue(channel);stop=()=>undefined;
});
afterEach(()=>{stop();vi.useRealTimers();vi.unstubAllGlobals();});
describe('actual manuscript watcher, revision invalidation not text merging',()=>{
 it('requires Postgres readiness with a bounded 5s server wait and immediate REST reconciliation',async()=>{
  start();await settle();expect(api.channel.mock.calls[0][1]).toEqual({config:{postgres_changes_options:{wait:true,timeout:5000}}});
  expect(role).toHaveBeenCalledWith('EDITOR');expect(changed).toHaveBeenCalledWith(1);
  status('SUBSCRIBED');await settle();expect(read).toHaveBeenCalledTimes(2);expect(changed).toHaveBeenCalledTimes(1);
 });
 it('recovers an entirely missed notification through the existing poll',async()=>{
  start();await settle();read.mockResolvedValue({data:{version:4},error:null});
  await vi.advanceTimersByTimeAsync(30_000);expect(changed.mock.calls.map(x=>x[0])).toEqual([1,4]);
 });
 it('deduplicates and orders events, never accepting malformed versions or another project',async()=>{
  start();await settle();for(const v of [8,8,7,0,-1,NaN,Infinity,3.2,'9',null,Number.MAX_SAFE_INTEGER+1])update(v);
  update(11,'another');update(10);expect(changed.mock.calls.map(x=>x[0])).toEqual([1,8,10]);
 });
 it('does not regress when an older HTTP read completes after a newer event',async()=>{
  const pending=deferred<{data:{version:number};error:null}>();read.mockReturnValueOnce(pending.promise);
  start();await settle();update(9);pending.resolve({data:{version:3},error:null});await settle();
  expect(changed.mock.calls.map(x=>x[0])).toEqual([9]);
 });
 it('coalesces reconnection signals in flight and performs a trailing role/version check',async()=>{
  const pending=deferred<{data:{version:number};error:null}>();read.mockReturnValueOnce(pending.promise);
  start();await settle();win.dispatchEvent(new Event('online'));win.dispatchEvent(new Event('focus'));status('SUBSCRIBED');
  expect(read).toHaveBeenCalledTimes(1);read.mockResolvedValue({data:{version:5},error:null});
  pending.resolve({data:{version:2},error:null});await settle();expect(read).toHaveBeenCalledTimes(2);
  expect(changed.mock.calls.map(x=>x[0])).toEqual([2,5]);
 });
 it('skips polling while hidden and reconciles a missed revision on foreground',async()=>{
  start();await settle();hidden=true;await vi.advanceTimersByTimeAsync(90_000);expect(read).toHaveBeenCalledTimes(1);
  read.mockResolvedValue({data:{version:6},error:null});hidden=false;doc.dispatchEvent(new Event('visibilitychange'));await settle();
  expect(changed).toHaveBeenLastCalledWith(6);expect(read).toHaveBeenCalledTimes(2);
 });
 it.each(['CHANNEL_ERROR','TIMED_OUT','CLOSED'])('retains REST reconciliation when the transport is %s',async state=>{
  start();await settle();read.mockResolvedValue({data:{version:7},error:null});status(state);await settle();
  expect(unavailable).toHaveBeenCalledOnce();expect(changed).toHaveBeenLastCalledWith(7);expect(role).not.toHaveBeenCalledWith(null);
 });
 it('does not interpret an expired JWT/network failure as permission or delete a draft',async()=>{
  api.rpc.mockResolvedValue({error:{code:'PGRST301'}});start();await settle();expect(unavailable).toHaveBeenCalledOnce();
  expect(role).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();
  api.rpc.mockResolvedValue({data:'EDITOR',error:null});win.dispatchEvent(new Event('online'));await settle();expect(role).toHaveBeenCalledWith('EDITOR');
 });
 it('revalidates revocation on foreground and ignores subsequent stale events',async()=>{
  start();await settle();api.rpc.mockResolvedValue({data:null,error:null});win.dispatchEvent(new Event('focus'));await settle();
  expect(role).toHaveBeenLastCalledWith(null);update(12);expect(changed).toHaveBeenCalledTimes(1);expect(read).toHaveBeenCalledTimes(1);
 });
 it('treats a document no longer visible to RLS as unavailable access',async()=>{
  read.mockResolvedValue({data:null,error:null});start();await settle();expect(role).toHaveBeenLastCalledWith(null);expect(changed).not.toHaveBeenCalled();
 });
 it('disposes once, suppresses in-flight reads, timers, events and late statuses',async()=>{
  const pending=deferred<{data:{version:number};error:null}>();read.mockReturnValueOnce(pending.promise);start();await settle();stop();stop();
  pending.resolve({data:{version:8},error:null});update(10);status('CHANNEL_ERROR');await vi.advanceTimersByTimeAsync(60_000);
  expect(changed).not.toHaveBeenCalled();expect(unavailable).not.toHaveBeenCalled();expect(api.removeChannel).toHaveBeenCalledOnce();expect(detach).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(0);
 });
 it('logout/account switch invalidates the view and releases the old subscription',async()=>{
  start();await settle();uid='other';account({id:'other'});update(14);status('SUBSCRIBED');await settle();
  expect(role).toHaveBeenLastCalledWith(null);expect(changed.mock.calls.map(x=>x[0])).toEqual([1]);expect(api.removeChannel).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(0);
 });
 it('does not allocate a channel or timers without a session',()=>{
  uid=null;start();expect(api.channel).not.toHaveBeenCalled();expect(api.rpc).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
 });
});
