import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cacheRewardInventory,cachedRewardInventory} from './reward-inventory-cache';
import type {RewardLibrary} from './gamification.models';
const library={definitions:[],unlocked:[{userId:'a',rewardId:'r'}],equipped:{userId:'a'}} as unknown as RewardLibrary;
beforeEach(()=>{const rows=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>rows.get(key)??null,setItem:(key:string,value:string)=>rows.set(key,value)});});
afterEach(()=>vi.unstubAllGlobals());
describe('offline reward inventory is a bounded account partition',()=>{
 it('does not restore a legacy cache from before ownership verification',()=>{localStorage.setItem('scriptoria.reward-inventory.v2.a',JSON.stringify({actor:'a',library}));expect(cachedRewardInventory('a')).toBeNull();});
 it('reopens previously acquired inventory for the same account',()=>{cacheRewardInventory('a',library);expect(cachedRewardInventory('a')).toEqual(library);});
 it('does not share cached ownership with another account',()=>{cacheRewardInventory('a',library);expect(cachedRewardInventory('b')).toBeNull();});
 it('rejects foreign grants and corrupt snapshots',()=>{cacheRewardInventory('b',library);expect(cachedRewardInventory('b')).toBeNull();localStorage.setItem('scriptoria.reward-inventory.v2.a','{broken');expect(cachedRewardInventory('a')).toBeNull();});
 it('does not persist unbounded inventory payloads',()=>{cacheRewardInventory('a',{...library,definitions:[{description:'x'.repeat(512001)}]} as unknown as RewardLibrary);expect(cachedRewardInventory('a')).toBeNull();});
});
