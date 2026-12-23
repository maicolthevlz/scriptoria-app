import { DestroyRef,Injector,runInInjectionContext } from '@angular/core';
import { describe,expect,it,vi } from 'vitest';
import { SessionService } from '../../core/services';
import { LocalEcosystemTestService } from '../../core/local-ecosystem-test.service';
import { InkRepository } from '../../data/repositories/ink.repository';
import { InkService } from './ink.service';
import { InkWallet } from './ink.models';
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>resolve=done);return {resolve,promise};}
const wallet=(userId='a',balance=100):InkWallet=>({userId,balance,lifetimeEarned:100,lifetimeSpent:100-balance,updatedAt:'2026-10-11'});
function setup(){
 let user:{id:string}|null={id:'a'};let listener!:(value:typeof user)=>void;
 const repository={getWallet:vi.fn().mockResolvedValue(wallet()),listLedger:vi.fn().mockResolvedValue([]),purchaseReward:vi.fn().mockResolvedValue(wallet('a',50)),purchaseMascotAccessory:vi.fn().mockResolvedValue(wallet('a',50)),restoreAcquisitions:vi.fn().mockResolvedValue(1)};
 const injector=Injector.create({providers:[
  {provide:SessionService,useValue:{user:()=>user,onUserChange:(callback:typeof listener)=>{listener=callback;callback(user);return vi.fn();}}},
  {provide:InkRepository,useValue:repository},{provide:DestroyRef,useValue:{onDestroy:vi.fn()}},
  {provide:LocalEcosystemTestService,useValue:{active:()=>false,decorateWallet:(v:InkWallet)=>v,decorateLedger:(v:unknown)=>v}},
 ]});
 return {service:runInInjectionContext(injector,()=>new InkService()),repository,change:(value:typeof user)=>{user=value;listener(user);}};
}
describe('server Tinta wallet lifecycle',()=>{
 it('loads older ledger entries with a stable cursor and deduplicates a repeated row',async()=>{const {service,repository}=setup();const rows=Array.from({length:20},(_,i)=>({id:'entry-'+i,direction:'EARN' as const,amount:1,reason:'TEST',balanceAfter:i+1,metadata:{},createdAt:'2026-10-26T00:00:00Z'}));repository.listLedger.mockResolvedValueOnce(rows);await service.initialize(true);repository.listLedger.mockResolvedValueOnce([rows[19],{...rows[19],id:'older'}]);await service.loadMoreLedger();expect(repository.listLedger).toHaveBeenLastCalledWith(20,{at:rows[19].createdAt,id:rows[19].id});expect(service.ledger()).toHaveLength(21);expect(service.hasMoreLedger()).toBe(false);expect(service.wallet().balance).toBe(100);});
 it('sends the displayed price for confirmation without changing it locally',async()=>{const {service,repository}=setup();expect(await service.purchaseReward('r',50)).toBe(true);expect(repository.purchaseReward).toHaveBeenCalledExactlyOnceWith('r',50);});
 it('never spends Tinta to restore ownership',async()=>{const {service,repository}=setup();expect(await service.restoreAcquisitions()).toBe(1);expect(repository.purchaseReward).not.toHaveBeenCalled();});
 it('serializes restoration with purchases and discards a late response after account change',async()=>{const {service,repository,change}=setup();const pending=deferred<number>();repository.restoreAcquisitions.mockReturnValueOnce(pending.promise);const restore=service.restoreAcquisitions();expect(await service.purchaseReward('r')).toBe(false);change({id:'b'});pending.resolve(1);expect(await restore).toBeNull();expect(service.wallet().userId).toBe('');});
 it('does not load on startup or invent a local balance',()=>{const {service,repository}=setup();expect(service.wallet().balance).toBe(0);expect(repository.getWallet).not.toHaveBeenCalled();});
 it('loads and spends using confirmed server responses',async()=>{const {service,repository}=setup();await service.initialize();expect(service.wallet().balance).toBe(100);expect(await service.purchaseReward('r')).toBe(true);expect(service.wallet().balance).toBe(50);expect(repository.purchaseReward).toHaveBeenCalledExactlyOnceWith('r');});
 it('keeps an already committed purchase successful when its ledger read fails',async()=>{const {service,repository}=setup();repository.listLedger.mockRejectedValue(new Error('offline'));expect(await service.purchaseReward('r')).toBe(true);expect(service.wallet().balance).toBe(50);expect(service.error()).toContain('confirmado');});
 it('reports insufficient funds without mutating the wallet',async()=>{const {service,repository}=setup();await service.initialize();repository.purchaseReward.mockRejectedValue(new Error('insufficient_ink'));expect(await service.purchaseReward('r')).toBe(false);expect(service.wallet().balance).toBe(100);});
 it('prevents simultaneous UI purchases',async()=>{const {service,repository}=setup();const pending=deferred<InkWallet>();repository.purchaseReward.mockReturnValue(pending.promise);const first=service.purchaseReward('r');expect(await service.purchaseReward('r2')).toBe(false);pending.resolve(wallet('a',20));expect(await first).toBe(true);expect(repository.purchaseReward).toHaveBeenCalledTimes(1);});
 it('discards late wallet reads on account switch and clears on logout',async()=>{const {service,repository,change}=setup();const pending=deferred<InkWallet>();repository.getWallet.mockReturnValueOnce(pending.promise);const first=service.initialize();change({id:'b'});repository.getWallet.mockResolvedValue(wallet('b',33));await service.initialize();pending.resolve(wallet('a',999));await first;expect(service.wallet().userId).toBe('b');expect(service.wallet().balance).toBe(33);change(null);expect(service.wallet().userId).toBe('');});
 it('ignores a purchase receipt from the previous account',async()=>{const {service,repository,change}=setup();const pending=deferred<InkWallet>();repository.purchaseReward.mockReturnValue(pending.promise);const first=service.purchaseReward('r');change({id:'b'});pending.resolve(wallet('a',999));expect(await first).toBe(false);expect(service.wallet().balance).toBe(0);});
});
