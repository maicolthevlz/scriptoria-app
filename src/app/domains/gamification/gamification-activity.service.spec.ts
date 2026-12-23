import '@angular/compiler';
import { DestroyRef,Injector,runInInjectionContext } from '@angular/core';
import { describe,expect,it,vi } from 'vitest';
import { SessionService } from '../../core/services';
import { GamificationRepository } from '../../data/repositories/gamification.repository';
import { InkRepository } from '../../data/repositories/ink.repository';
import { RewardPersonalizationService } from './reward-personalization.service';
import { GamificationService } from './gamification.service';
import { ProgressionAccessService } from './progression-access.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { BrandOrchestratorService } from '../../shared/motion/brand/brand-orchestrator.service';
import { SoundService } from '../../shared/sound/sound.service';
import { GamificationActivityService } from './gamification-activity.service';
import { progressionLevels } from './progression-catalog';
function setup(){
 let user:{id:string}|null={id:'a'};let listener!:(value:typeof user)=>void;
 const before={level:8,totalXp:200,currentStreak:2},after={level:16,totalXp:500,currentStreak:2};
 const repository={getGamification:vi.fn().mockResolvedValueOnce(before).mockResolvedValue(after),getRewardLibrary:vi.fn().mockResolvedValue({unlocked:[]}),getUserAchievements:vi.fn().mockResolvedValue([]),refreshStats:vi.fn().mockResolvedValue({}),claimWriterLegendary:vi.fn().mockResolvedValue(false)};
 const ink={getWallet:vi.fn().mockResolvedValueOnce({userId:'a',lifetimeEarned:90}).mockResolvedValue({userId:'a',lifetimeEarned:145})};
 const motion={celebrateProgression:vi.fn()},brand={levelChanged:vi.fn(),streakChanged:vi.fn(),achievementUnlocked:vi.fn(),legendaryWriterReached:vi.fn()};
 const injector=Injector.create({providers:[
  {provide:SessionService,useValue:{user:()=>user,onUserChange:(cb:typeof listener)=>{listener=cb;cb(user);return vi.fn();}}},
  {provide:DestroyRef,useValue:{onDestroy:vi.fn()}},{provide:GamificationRepository,useValue:repository},{provide:InkRepository,useValue:ink},
  {provide:RewardPersonalizationService,useValue:{adoptLibrary:vi.fn()}},{provide:GamificationService,useValue:{invalidateProgress:vi.fn()}},
  {provide:ProgressionAccessService,useValue:{refresh:vi.fn().mockResolvedValue(undefined),snapshot:()=>({titles:[]})}},{provide:ScriptoriaMotionService,useValue:motion},
  {provide:BrandOrchestratorService,useValue:brand},{provide:SoundService,useValue:{play:vi.fn()}},
 ]});
 return {service:runInInjectionContext(injector,()=>new GamificationActivityService()),repository,ink,motion,brand,change:(value:typeof user)=>{user=value;listener(user);}};
}
describe('authoritative progression feedback',()=>{
 it('does not replay the seal when an ordinary refresh has not earned a new level',async()=>{const {service,repository,brand}=setup();repository.getGamification.mockReset().mockResolvedValue({level:16,totalXp:500,currentStreak:2});await service.syncAuthoritativeProgress('WORD_COUNT_UPDATED');expect(brand.levelChanged).not.toHaveBeenCalled();expect(service.levelResult()).toBeNull();});
 it('merges successive level jumps until dismissed',async()=>{const {service,repository}=setup();await service.syncAuthoritativeProgress('CHAPTER_COMPLETED');repository.getGamification.mockResolvedValueOnce({level:16,totalXp:500,currentStreak:2}).mockResolvedValueOnce({level:18,totalXp:550,currentStreak:2});await service.syncAuthoritativeProgress('WORD_COUNT_UPDATED');expect(service.levelResult()).toMatchObject({previousLevel:8,level:18,xpGained:350,inkGained:55});});
 it('reports a multi-level jump and actual earned Tinta, not a predicted payout',async()=>{const {service}=setup();const result=await service.syncAuthoritativeProgress('WRITING_SESSION_COMPLETED');expect(result).toMatchObject({previousLevel:8,level:16,xpGained:300,inkGained:55});expect(progressionLevels(result!.previousLevel,result!.level).map(s=>s.level)).toEqual([9,10,11,12,13,14,15,16]);expect(service.levelResult()).toEqual(result);});
 it('retains the level summary through ordinary autosaves until dismissed',async()=>{const {service}=setup();await service.syncAuthoritativeProgress('CHAPTER_COMPLETED');const first=service.levelResult();await service.syncAuthoritativeProgress('WORD_COUNT_UPDATED');expect(service.levelResult()).toBe(first);service.clearLastResult();expect(service.levelResult()).toBeNull();});
 it('does not invent Tinta when the optional wallet read fails',async()=>{const {service,ink}=setup();ink.getWallet.mockRejectedValue(new Error('offline'));const result=await service.syncAuthoritativeProgress('CHAPTER_COMPLETED');expect(result?.level).toBe(16);expect(result?.inkGained).toBeNull();});
 it('discards queued work if the caller logs out before it starts',async()=>{const {service,repository,change}=setup();const pending=service.syncAuthoritativeProgress('CHAPTER_COMPLETED');change(null);expect(await pending).toBeNull();expect(repository.refreshStats).not.toHaveBeenCalled();});
 it('does not publish a late progression event to another account',async()=>{const {service,repository,change,motion}=setup();let resolve!:(value:unknown)=>void;repository.refreshStats.mockReturnValue(new Promise(done=>resolve=done));const pending=service.syncAuthoritativeProgress('CHAPTER_COMPLETED');await Promise.resolve();await Promise.resolve();await Promise.resolve();change({id:'b'});resolve({});expect(await pending).toBeNull();expect(service.lastResult()).toBeNull();expect(motion.celebrateProgression).not.toHaveBeenCalled();});
});
