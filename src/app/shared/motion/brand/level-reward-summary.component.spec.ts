import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import type { ProgressionSyncResult } from '../../../domains/gamification/gamification-activity.service';
import type { RewardDefinition } from '../../../domains/gamification/gamification.models';
import { LevelRewardSummaryComponent } from './level-reward-summary.component';
function setup() {
  const component=runInInjectionContext(Injector.create({providers:[]}),()=>new LevelRewardSummaryComponent());
  const result=signal<ProgressionSyncResult>({reason:'WORD_COUNT_UPDATED',previousLevel:8,level:16,xpGained:300,totalXp:900,inkGained:55,unlockedRewards:[],unlockedAchievements:[],unlockedTitles:[{id:'t',name:'Tejedor',level:16}],previousStreak:1,currentStreak:1,syncedAt:'2026-10-11'});
  Object.defineProperty(component,'result',{value:result});return {component,result};
}
describe('lazy confirmed level reward summary',()=>{
  it('shows every crossed level and confirmed values, never predicted Tinta',()=>{
    const {component,result}=setup();expect(component.levels()).toEqual([9,10,11,12,13,14,15,16]);expect(component.result().inkGained).toBe(55);result.update(value=>({...value,inkGained:null}));expect(component.result().inkGained).toBeNull();expect(component.reasonLabel()).toBe('guardar tu escritura');
  });
  it('paginates a large grant list without dropping rewards or mutating receipts',()=>{
    const {component,result}=setup();const rewards=Array.from({length:101},(_,id)=>({id:String(id),name:String(id)} as RewardDefinition));result.update(value=>({...value,unlockedRewards:rewards}));expect(component.visibleRewards()).toHaveLength(6);const shown=[];for(let page=0;page<component.pageCount();page++){component.page.set(page);shown.push(...component.visibleRewards().map(reward=>reward.id));}expect(shown).toEqual(rewards.map(reward=>reward.id));expect(result().unlockedRewards).toBe(rewards);
  });
  it('labels tools, sounds and cosmetics separately',()=>{
    const {component}=setup();expect(component.kindLabel({kind:'FEATURE',config:{sound:'wind'}} as unknown as RewardDefinition)).toBe('Sonido');expect(component.kindLabel({kind:'FEATURE',config:{feature:'NAMES'}} as unknown as RewardDefinition)).toBe('Herramienta');expect(component.kindLabel({kind:'PROFILE_FRAME',config:{}} as unknown as RewardDefinition)).toBe('Marco');
  });
});
