import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { LevelRouteComponent } from './level-route.component';
import { GamificationService } from './gamification.service';
import { calculateLevel } from './gamification.models';
import { simulateXpCurve } from './xp-model';

function setup() {
  const info=signal<ReturnType<typeof calculateLevel>|null>(null);
  const game={levelInfo:info,loadDashboard:vi.fn().mockResolvedValue(undefined)};
  const injector=Injector.create({providers:[{provide:GamificationService,useValue:game}]});
  const component=runInInjectionContext(injector,()=>new LevelRouteComponent());
  const level=signal(8),verified=signal(true);
  Object.assign(component,{level,levelVerified:verified});
  return {component,game,info,level,verified};
}
describe('level route consumes existing progress, never generates it',()=>{
  it('loads the existing dashboard instead of introducing a new XP repository',()=>{
    const {component,game}=setup();component.ngOnInit();expect(game.loadDashboard).toHaveBeenCalledOnce();
  });
  it('does not present unsynchronized XP as current',()=>{
    const {component,info}=setup();info.set(calculateLevel(0));expect(component.progress()).toBeNull();
  });
  it('uses the actual current-level XP when revisions match',()=>{
    const {component,info}=setup();
    info.set(calculateLevel(simulateXpCurve().find(row=>row.level===8)!.cumulativeXp+5));
    expect(component.progress()?.currentXp).toBe(5);
  });
  it('does not invent a current level when access has not been verified',()=>{
    const {component,verified}=setup();verified.set(false);
    expect(component.steps().some(step=>step.current||step.completed||step.reached)).toBe(false);
    expect(component.nextReward()).toBeNull();expect(component.chapterProgress(1,10)).toBe(0);
  });
  it('filters Tinta to exactly the existing 50 bonuses in category and level views',()=>{
    const {component}=setup();component.category.set('INK');
    expect(component.categoryRewards('INK')).toHaveLength(50);
    expect(component.filteredSteps(1,10)).toHaveLength(10);
    expect(component.matchingRewards(component.steps()[0].rewards)).toHaveLength(1);
  });
  it('bounds chapter counters and keeps the maximum-level projection finite',()=>{
    const {component,level,info}=setup();level.set(50);info.set(calculateLevel(1_000_000));
    expect(component.chapterProgress(1,10)).toBe(10);expect(component.chapterProgress(41,50)).toBe(10);
    expect(component.nextReward()).toBeNull();expect(component.progress()?.progressPercent).toBe(100);
  });
});
