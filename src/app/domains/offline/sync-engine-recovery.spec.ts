import { signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SyncEngineService } from './sync-engine.service';
import { OfflineRecord } from './offline.models';

function fixture() {
  let records = ['unopened-a','unopened-b'].map((projectId,index) => ({projectId,localId:String(index),syncState:'LOCAL'} as OfflineRecord));
  const store = {listAll:vi.fn(async()=>records),listAllMediaUploads:vi.fn(async()=>[]),enqueueAllLocal:vi.fn(async()=>{})};
  const online=signal(true);
  const sync={online,initialize:vi.fn(async()=>{}),syncEverything:vi.fn(async()=>({synced:0,conflicts:0,deferred:0})),syncProject:vi.fn(async(projectId:string)=>{
    records=records.filter(record=>record.projectId!==projectId);
    return {synced:1,conflicts:0,deferred:0};
  })};
  // Invoke the production coordinator against controlled ports and a fake
  // clock; Angular rendering is not involved in recovery scheduling.
  const engine=Object.assign(Object.create(SyncEngineService.prototype),{
    store,sync,online,pending:signal(0),conflicts:signal(0),ready:signal(false),storageError:signal(''),
    attempt:0,started:false,draining:false,destroyed:false,wakeRequested:false,projects:new Set(),
  }) as SyncEngineService;
  return {engine,store,sync,records};
}
afterEach(()=>vi.useRealTimers());

describe('durable queue discovery and retry coordination',()=>{
  it('discovers all unopened projects at startup and drains them without an editor',async()=>{
    vi.useFakeTimers();const s=fixture();await s.engine.start();await vi.advanceTimersByTimeAsync(1);
    expect(s.sync.syncProject.mock.calls.map(([id])=>id)).toEqual(['unopened-a','unopened-b']);
    expect(s.engine.pending()).toBe(0);expect(s.engine.ready()).toBe(true);
  });
  it('continues with another project after a per-project failure and schedules retry',async()=>{
    vi.useFakeTimers();const s=fixture();s.sync.syncProject.mockRejectedValueOnce(new Error('backend unavailable'));
    await s.engine.start();await vi.advanceTimersByTimeAsync(1);
    expect(s.sync.syncProject).toHaveBeenCalledWith('unopened-b');expect(s.engine.pending()).toBe(1);
    await vi.advanceTimersByTimeAsync(6000);
    expect(s.engine.pending()).toBe(0);expect(s.sync.syncProject).toHaveBeenCalledTimes(3);
  });
  it('does not present a disk read failure as an empty synchronized outbox',async()=>{
    vi.useFakeTimers();const s=fixture();s.engine.pending.set(7);s.store.listAll.mockRejectedValue(new Error('SQLite unavailable'));
    await expect(s.engine.start()).rejects.toThrow('Local storage unavailable');
    expect(s.engine.pending()).toBe(7);expect(s.engine.storageError()).toContain('almacenamiento');
  });
  it('coalesces a save arriving during an in-flight drain and keeps both projects',async()=>{
    vi.useFakeTimers();const s=fixture();let release!:(value:{synced:number;conflicts:number;deferred:number})=>void;
    s.sync.syncProject.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
    await s.engine.start();const drain=(s.engine as unknown as {drain():Promise<void>}).drain();
    await vi.waitFor(()=>expect(s.sync.syncProject).toHaveBeenCalledOnce());
    s.engine.kick();release({synced:0,conflicts:0,deferred:1});await drain;
    await vi.advanceTimersByTimeAsync(1);
    expect(s.engine.pending()).toBe(0);
  });
  it('confirms fresh local counters while a transport remains blocked',async()=>{
    vi.useFakeTimers();const s=fixture();
    let release!:(value:{synced:number;conflicts:number;deferred:number})=>void;
    s.sync.syncProject.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
    await s.engine.start();const drain=(s.engine as unknown as {drain():Promise<void>}).drain();
    await vi.waitFor(()=>expect(s.sync.syncProject).toHaveBeenCalledOnce());
    s.records.push({projectId:'new-local-commit',localId:'new',syncState:'PENDING'} as OfflineRecord);
    s.engine.kick();
    await vi.waitFor(()=>expect(s.engine.ready()).toBe(true));
    expect(s.engine.pending()).toBe(3);
    release({synced:0,conflicts:0,deferred:1});await drain;
  });
});
