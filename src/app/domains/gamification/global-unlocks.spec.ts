import '@angular/compiler';
import {Injector,runInInjectionContext,signal} from '@angular/core';
import {describe,it,expect,vi} from 'vitest';
import {parseUnlockProgress,unlockProgressPercent} from './unlock-progress';
import {ProfileCardBackgroundPickerComponent} from '../../shared/components/profile-card-background-picker.component';
import {ProfileCardBackgroundSelectionService} from '../../shared/profile-card-background-selection.service';
import {RewardPersonalizationService} from './reward-personalization.service';
import {inkPurchasePrice} from './progression-catalog';
import type {RewardDefinition} from './gamification.models';

describe('global unlock presentation does not manufacture ownership',()=>{
 it('rejects a late snapshot belonging to another account',()=>{
  expect(()=>parseUnlockProgress({userId:'b',items:[]},'a')).toThrow('actor');
 });
 it('keeps server requirements/progress without converting completion into ownership',()=>{
  const row={rewardId:'frame',requirement:'Logro: Diez capítulos',current:10,required:10,owned:false};
  expect(parseUnlockProgress({userId:'a',items:[row]},'a')['frame']).toEqual(row);
  expect(unlockProgressPercent(row)).toBe(100);expect(row.owned).toBe(false);
 });
 it('rejects malformed/negative progress rather than claiming it is complete',()=>{
  expect(Object.keys(parseUnlockProgress({userId:'a',items:[{rewardId:'x',current:-1,required:2,owned:false,requirement:'Ads'}]},'a'))).toEqual([]);
  expect(()=>parseUnlockProgress(null,'a')).toThrow();
 });
 it('accepts a shop price only on the explicit existing economy contract',()=>{
  const reward={kind:'PROFILE_FRAME',origin:'EVENT',unlockRule:'TINTA',isPermanent:true,config:{ink_price:400,unlockPolicyVersion:1,unlockSource:'SHOP'}} as RewardDefinition;
  expect(inkPurchasePrice(reward)).toBe(400);
  expect(inkPurchasePrice({...reward,config:{ink_price:400}})).toBeNull();
  expect(inkPurchasePrice({...reward,unlockRule:'PREMIUM'})).toBeNull();
  expect(inkPurchasePrice({...reward,unlockRule:'REWARDED_ADS'})).toBeNull();
 });
 it('shows locked card art and requirements; only owned inventory enables selection',()=>{
  const owned=new Set<string>(),definition={id:'card',config:{cardBackgroundId:'pixel-nocturno'}};
  const library=signal({definitions:[definition],unlockProgress:{card:{requirement:'Nivel 24'}}});
  const selection={isEquipped:()=>false,equip:vi.fn()};
  const injector=Injector.create({providers:[{provide:RewardPersonalizationService,useValue:{library,isUnlocked:(id:string)=>owned.has(id)}},{provide:ProfileCardBackgroundSelectionService,useValue:selection}]});
  const picker=runInInjectionContext(injector,()=>new ProfileCardBackgroundPickerComponent());
  expect(picker.backgrounds().some(item=>item.id==='pixel-nocturno')).toBe(true);
  expect(picker.isUnlocked('pixel-nocturno')).toBe(false);expect(picker.requirement('pixel-nocturno')).toBe('Nivel 24');
  expect(picker.isUnlocked('nonexistent')).toBe(false);expect(selection.equip).not.toHaveBeenCalled();
  owned.add('card');expect(picker.isUnlocked('pixel-nocturno')).toBe(true);
  owned.clear();library.set({definitions:[],unlockProgress:{card:{requirement:'Nivel 24'}}});expect(picker.isUnlocked('pixel-nocturno')).toBe(false);
 });
});
