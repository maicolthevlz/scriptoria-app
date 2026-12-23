import {uiText} from '../../shared/i18n/ui-locale';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { SessionService } from '../../core/services';
import { GamificationRepository } from '../../data/repositories/gamification.repository';
import { InkRepository } from '../../data/repositories/ink.repository';
import { ProgressionAccessService } from './progression-access.service';
import { AchievementDefinition, GamificationEventType, RewardDefinition } from './gamification.models';
import { RewardPersonalizationService } from './reward-personalization.service';
import { GamificationService } from './gamification.service';
import { ScriptoriaMotionService } from '../../shared/motion/scriptoria-motion.service';
import { BrandOrchestratorService } from '../../shared/motion/brand/brand-orchestrator.service';
import { SoundService } from '../../shared/sound/sound.service';

const IMPORTANT_XP_THRESHOLD = 50;

export interface ProgressionSyncResult {
  reason: GamificationEventType;
  xpGained: number;
  totalXp: number;
  level: number;
  previousLevel?: number;
  inkGained?: number | null;
  unlockedRewards: RewardDefinition[];
  unlockedAchievements: AchievementDefinition[];
  unlockedTitles?: {id:string;name:string;level:number}[];
  previousStreak: number;
  currentStreak: number;
  syncedAt: string;
}

@Injectable({ providedIn: 'root' })
export class GamificationActivityService {
  private readonly sessions = inject(SessionService);
  private readonly repository = inject(GamificationRepository);
  private readonly ink = inject(InkRepository);
  private readonly progressionAccess = inject(ProgressionAccessService);
  private readonly personalization = inject(RewardPersonalizationService);
  private readonly gamification = inject(GamificationService);
  private readonly motion = inject(ScriptoriaMotionService);
  private readonly brand = inject(BrandOrchestratorService);
  private readonly sound = inject(SoundService);
  private queue: Promise<void> = Promise.resolve();

  readonly refreshing = signal(false);
  readonly lastResult = signal<ProgressionSyncResult | null>(null);
  readonly levelResult = signal<ProgressionSyncResult | null>(null);
  readonly error = signal<string | null>(null);
  private account:string|null=null;
  private revision=0;
  constructor(){inject(DestroyRef).onDestroy(this.sessions.onUserChange(user=>this.bind(user?.id??null)));}
  private bind(id:string|null):void{
    if(id===this.account)return;
    this.account=id;this.revision++;this.lastResult.set(null);this.levelResult.set(null);this.refreshing.set(false);this.error.set(null);
  }

  /**
   * Synchronizes progression after a mutation already accepted by a protected
   * server RPC. It never receives an XP amount from the caller: the result is
   * the difference between two server-owned progression snapshots.
   */
  syncAuthoritativeProgress(reason: GamificationEventType): Promise<ProgressionSyncResult | null> {
    const userId=this.sessions.user()?.id;
    const synchronization = this.queue.then(() => userId && this.sessions.user()?.id===userId ? this.runSynchronization(reason) : null);
    this.queue = synchronization.then(() => undefined, () => undefined);
    return synchronization;
  }

  clearLastResult(): void {
    this.lastResult.set(null);
    this.levelResult.set(null);
  }

  private async runSynchronization(reason: GamificationEventType): Promise<ProgressionSyncResult | null> {
    const userId = this.sessions.user()?.id;
    if (!userId) return null;
    this.bind(userId);
    const revision=this.revision;
    const current=()=>revision===this.revision && this.sessions.user()?.id===userId;
    this.refreshing.set(true);
    this.error.set(null);
    try {
      const [beforeProgression, beforeRewards, beforeAchievements, beforeInk] = await Promise.all([
        this.repository.getGamification(userId),
        this.repository.getRewardLibrary(userId),
        this.repository.getUserAchievements(userId),
        this.ink.getWallet().catch(()=>null),
      ]);
      if(!current())return null;
      await this.repository.refreshStats(userId);
      if(!current())return null;
      const legendaryUnlocked = await this.repository.claimWriterLegendary();
      if(!current())return null;
      const [afterProgression, afterRewards, afterAchievements, afterInk] = await Promise.all([
        this.repository.getGamification(userId),
        this.repository.getRewardLibrary(userId),
        this.repository.getUserAchievements(userId),
        this.ink.getWallet().catch(()=>null),
      ]);
      if (!afterProgression || !current()) return null;
      await this.progressionAccess.refresh(true);
      if(!current())return null;
      const previousRewardIds = new Set(beforeRewards.unlocked.map(item => item.rewardId));
      const unlockedRewards = afterRewards.unlocked
        .filter(item => !previousRewardIds.has(item.rewardId))
        .flatMap(item => item.reward ? [item.reward] : []);
      const previousAchievementIds = new Set(beforeAchievements.map(item => item.achievementId));
      const unlockedAchievements = afterAchievements
        .filter(item => !previousAchievementIds.has(item.achievementId))
        .flatMap(item => item.achievement ? [item.achievement] : []);
      const result: ProgressionSyncResult = {
        reason,
        xpGained: Math.max(0, afterProgression.totalXp - (beforeProgression?.totalXp ?? 0)),
        totalXp: afterProgression.totalXp,
        level: afterProgression.level,
        previousLevel: beforeProgression?.level ?? afterProgression.level,
        inkGained: beforeInk?.userId===userId && afterInk?.userId===userId ? Math.max(0,afterInk.lifetimeEarned-beforeInk.lifetimeEarned) : null,
        unlockedRewards,
        unlockedAchievements,
        unlockedTitles: (this.progressionAccess.snapshot()?.titles??[]).filter(title=>title.unlocked && title.level>(beforeProgression?.level??afterProgression.level) && title.level<=afterProgression.level),
        previousStreak: beforeProgression?.currentStreak ?? 0,
        currentStreak: afterProgression.currentStreak,
        syncedAt: new Date().toISOString(),
      };
      this.personalization.adoptLibrary(afterRewards);
      this.gamification.invalidateProgress(userId);
      this.lastResult.set(result);
      if(result.level>(result.previousLevel??result.level)){
        const pending=this.levelResult();
        this.levelResult.set(pending ? {...result,previousLevel:pending.previousLevel,xpGained:pending.xpGained+result.xpGained,
          inkGained:pending.inkGained==null || result.inkGained==null ? null : pending.inkGained+result.inkGained,
          unlockedRewards:[...new Map([...pending.unlockedRewards,...result.unlockedRewards].map(r=>[r.id,r])).values()],
          unlockedAchievements:[...new Map([...pending.unlockedAchievements,...result.unlockedAchievements].map(a=>[a.id,a])).values()],
          unlockedTitles:[...new Map([...(pending.unlockedTitles??[]),...(result.unlockedTitles??[])].map(t=>[t.id,t])).values()]} : result);
      }
      this.motion.celebrateProgression(result);

      // El sello y la vela se piden desde aquí y no desde el home: esta
      // sincronización es el único sitio donde se sabe el nivel y la racha
      // **después** de haber cambiado, y corre se esté donde se esté.
      //
      // Quien decide si salen es la política, no esto: compara contra lo ya
      // celebrado, así que llamar de más es inofensivo. El nivel va primero
      // porque si ambos suben a la vez, subir de rango pesa más que un día más.
      if (result.level > (result.previousLevel ?? result.level)) this.brand.levelChanged(result.level);
      this.brand.streakChanged(result.currentStreak);
      if (result.unlockedAchievements.length) this.brand.achievementUnlocked(result.unlockedAchievements[0]?.key);
      if (legendaryUnlocked) this.brand.legendaryWriterReached();
      if (result.unlockedRewards.length) this.sound.play('rewardUnlocked');
      if (reason === 'WRITING_GOAL_COMPLETED') this.sound.play('goalCompleted');
      if (reason === 'PROJECT_COMPLETED') this.sound.play('storyCompleted');
      const hasMajorCelebration = result.level > (beforeProgression?.level ?? 0)
        || result.currentStreak > result.previousStreak
        || result.unlockedAchievements.length > 0
        || result.unlockedRewards.length > 0;
      if (!hasMajorCelebration && result.xpGained >= IMPORTANT_XP_THRESHOLD) this.sound.play('importantXp');
      return result;
    } catch {
      if(current())this.error.set(uiText("El progreso se sincronizará al volver a abrir Gamificación."));
      return null;
    } finally {
      if(current())this.refreshing.set(false);
    }
  }
}
