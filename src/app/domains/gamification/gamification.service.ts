import {uiText} from '../../shared/i18n/ui-locale';
import { DestroyRef, Injectable, Injector, computed, inject, signal } from '@angular/core';
import { SessionService } from '../../core/services';
import { ClientReadCacheService } from '../../core/client-read-cache.service';
import {
  AchievementDefinition,
  GamificationDashboard,
  GamificationProfileIdentity,
  GamificationProgression,
  LevelInfo,
  RankInfo,
  RANK_DEFINITIONS,
  TitleDefinition,
  UserAchievement,
  UserGamification,
  UserStats,
  UserTitle,
  WritingGoals,
  calculateLevel,
  findRankForLevel,
  formatXp,
} from '../gamification/gamification.models';
import { GamificationRepository } from '../../data/repositories/gamification.repository';
import { ACHIEVEMENT_CATEGORIES } from '../gamification/achievement-catalog';
import { ShieldSituation, dayKey, shieldSituation } from './streak-shield';
import { DailyGoalState, dailyGoal, wordsToRescue } from './daily-goal';
import {knownOffline} from '../../data/supabase/offline-save-policy';

/**
 * Traduce la negativa del servidor a algo que se pueda leer.
 *
 * Ninguno de estos casos es un fallo: son el servidor diciendo que no
 * procedía. Enseñar «error inesperado» cuando lo que pasa es que el día ya
 * contaba sería culpar al escritor de una regla que no ve.
 */
function shieldRefusalMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (raw.includes('no_shields')) return uiText("No te quedan escudos. Se gana uno cada siete días de racha.");
  if (raw.includes('day_already_counted')) return uiText("Ese día ya contaba: no hace falta gastar nada.");
  if (raw.includes('nothing_to_join')) return uiText("La racha ya se había roto antes de ese día. Un escudo cubre uno, no dos.");
  if (raw.includes('shield_window')) return uiText("Solo se puede recuperar el día de ayer.");
  return uiText("No fue posible recuperar el día. Inténtalo de nuevo.");
}

@Injectable({ providedIn: 'root' })
export class GamificationService {
  private readonly session = inject(SessionService);
  private readonly repository = inject(GamificationRepository);
  private readonly cache = inject(ClientReadCacheService);
  private readonly injector=inject(Injector);
  private async readProfile(section:'dashboard'|'titles'|'identity',options:{readonly force?:boolean}={}):Promise<void>{
    const reader=await import('./offline-profile-reader');
    return reader.readProfile(section,{view:this,session:this.session,repository:this.repository,cache:this.cache,snapshots:this.injector.get(reader.OfflineProfileCache)},options);
  }
  readonly profileStale=signal(false);
  readonly profileSavedAt=signal<string|null>(null);

  readonly loading = signal(false);
  readonly dashboard = signal<GamificationDashboard | null>(null);
  readonly userGamification = signal<UserGamification | null>(null);
  readonly userStats = signal<UserStats | null>(null);
  readonly achievements = signal<AchievementDefinition[]>([]);
  readonly titles = signal<TitleDefinition[]>([]);
  readonly userAchievements = signal<UserAchievement[]>([]);
  readonly userTitles = signal<UserTitle[]>([]);
  readonly profileIdentity = signal<GamificationProfileIdentity | null>(null);
  readonly error = signal<string | null>(null);
  private account:string|null=null;
  constructor(){
    const destroy=inject(DestroyRef);
    const reconnect=()=>{if(this.session.user()&&!knownOffline()){void this.loadDashboard({force:true});void this.loadProfileIdentity({force:true});}};
    if(typeof window!=='undefined')window.addEventListener('online',reconnect);
    destroy.onDestroy(()=>{if(typeof window!=='undefined')window.removeEventListener('online',reconnect);});
    destroy.onDestroy(this.session.onUserChange(user=>{
    const id=user?.id??null;if(id===this.account)return;this.account=id;
    this.loading.set(false);this.dashboard.set(null);this.userGamification.set(null);this.userStats.set(null);
    this.achievements.set([]);this.userAchievements.set([]);this.titles.set([]);this.userTitles.set([]);this.profileIdentity.set(null);this.error.set(null);
    this.profileStale.set(false);this.profileSavedAt.set(null);
  }));}
  readonly currentUserEmail = computed(() => this.session.user()?.email ?? null);
  readonly progression = computed<GamificationProgression | null>(() => this.dashboard()?.progression ?? null);

  readonly levelInfo = computed<LevelInfo | null>(() => {
    const g = this.userGamification();
    if (!g) return null;
    return calculateLevel(g.totalXp);
  });

  readonly rankInfo = computed<RankInfo | null>(() => {
    const g = this.userGamification();
    if (!g) return null;
    return findRankForLevel(g.level);
  });

  readonly nextRank = computed<RankInfo | null>(() => {
    const current = this.rankInfo();
    if (!current) return null;
    const index = RANK_DEFINITIONS.findIndex(rank => rank.rank === current.rank);
    return index >= 0 ? RANK_DEFINITIONS[index + 1] ?? null : null;
  });

  readonly levelProgress = computed(() => {
    const info = this.levelInfo();
    if (!info) return 0;
    return info.progressPercent;
  });

  readonly achievementCategories = ACHIEVEMENT_CATEGORIES;

  /* ── El seguro de racha ──────────────────────────────────────────── */

  /**
   * Qué le pasa a la racha ahora mismo y si hay un día que se pueda recuperar.
   *
   * Se calcula sobre el calendario que ya trae el panel, así que no cuesta una
   * consulta más. La decisión vive en `streak-shield`, que es puro; aquí solo
   * se le dan los datos.
   */
  readonly streakSituation = computed<ShieldSituation | null>(() => {
    const dash = this.dashboard();
    if (!dash) return null;
    const days = dash.progression.activityDays;
    return shieldSituation({
      today: dayKey(new Date()),
      activeDates: new Set(days.filter(day => !day.shielded).map(day => day.date)),
      frozenDates: new Set(days.filter(day => day.shielded).map(day => day.date)),
      currentStreak: dash.streakInfo.daily,
      shields: dash.streakInfo.shields,
    });
  });


  /**
   * La meta de hoy y el mínimo que salva el día.
   *
   * Sale del calendario que ya trae el panel, así que no cuesta una consulta
   * más. Nula sin panel: preferimos no enseñar meta a enseñar una inventada.
   */
  readonly todayGoal = computed<DailyGoalState | null>(() => {
    const dash = this.dashboard();
    if (!dash) return null;
    const today = dayKey(new Date());
    const days = dash.progression.activityDays;
    return dailyGoal({
      days,
      today,
      weeklyWords: dash.progression.goals.weeklyWords,
      writtenToday: days.find(day => day.date === today)?.wordsWritten ?? 0,
    });
  });

  /** Palabras que faltan para que el día cuente. */
  readonly wordsToRescueToday = computed(() => {
    const goal = this.todayGoal();
    return goal ? wordsToRescue(goal) : 0;
  });

  readonly repairing = signal(false);
  readonly repairMessage = signal('');

  /**
   * Gasta un escudo en el día que quedó vacío.
   *
   * No se decide aquí si procede: se pide y el servidor contesta. Si dijera
   * que no, el mensaje explica por qué en vez de dejar un botón que no hace
   * nada. Al terminar se recarga el panel a la fuerza —la racha la calcula el
   * servidor, y creerse la cuenta local sería enseñar un número inventado.
   */
  async repairStreak(): Promise<boolean> {
    const day = this.streakSituation()?.repairDate;
    if (!day || this.repairing()) return false;

    this.repairing.set(true);
    this.repairMessage.set('');
    try {
      await this.repository.useStreakShield(day);
      await this.loadDashboard({ force: true });
      this.repairMessage.set(uiText("Día recuperado. Tu racha sigue en pie."));
      return true;
    } catch (error) {
      this.repairMessage.set(shieldRefusalMessage(error));
      // El servidor pudo rechazarlo porque el panel estaba viejo; recargarlo
      // deja la pantalla contando la verdad.
      await this.loadDashboard({ force: true });
      return false;
    } finally {
      this.repairing.set(false);
    }
  }

  async loadDashboard(options:{readonly force?:boolean}={}):Promise<void>{await this.readProfile('dashboard',options);}

  async loadAchievements(options: { readonly force?: boolean } = {}): Promise<void> {
    const user = this.session.user();
    if (!user) return;
    this.error.set(null);
    try {
      const [definitions, userAch] = await Promise.all([
        this.cache.getOrLoad(
          'gamification:achievement-definitions',
          () => this.repository.getAchievementDefinitions(),
          { scope: 'gamification', ttlMs: 10 * 60_000, force: options.force },
        ),
        this.cache.getOrLoad(
          `gamification:${user.id}:achievements`,
          () => this.repository.getUserAchievements(user.id),
          { scope: 'gamification', ttlMs: 30_000, force: options.force },
        ),
      ]);
      if(this.session.user()?.id!==user.id)return;
      this.achievements.set(definitions);
      this.userAchievements.set(userAch);
    } catch {
      if(this.session.user()?.id===user.id)this.error.set(uiText("Error al cargar logros."));
    }
  }

  async loadTitles(options:{readonly force?:boolean}={}):Promise<void>{await this.readProfile('titles',options);}

  async loadProfileIdentity(options:{readonly force?:boolean}={}):Promise<void>{await this.readProfile('identity',options);}

  async equipTitle(titleId: string | null): Promise<void> {
    const user = this.session.user();
    if (!user) return;
    try {
      await this.repository.equipTitle(user.id, titleId);
      if(this.session.user()?.id!==user.id)return;
      this.userGamification.update(g => g ? { ...g, equippedTitleId: titleId } : g);
      this.dashboard.update(dashboard => dashboard ? {
        ...dashboard,
        userGamification: { ...dashboard.userGamification, equippedTitleId: titleId },
      } : dashboard);
      this.invalidateProgress(user.id);
    } catch {
      if(this.session.user()?.id===user.id)this.error.set(uiText("Error al equipar título."));
    }
  }

  async updateWritingGoals(goals: WritingGoals): Promise<boolean> {
    const user = this.session.user();
    const current = this.dashboard();
    if (!user || !current) return false;
    this.error.set(null);
    try {
      const saved = await this.repository.updateWritingGoals(user.id, goals);
      if(this.session.user()?.id!==user.id)return false;
      const weekly = current.progression.weekly;
      this.dashboard.set({
        ...current,
        progression: {
          ...current.progression,
          goals: saved,
          weekly: {
            ...weekly,
            wordsGoalPercent: goalPercent(weekly.wordsWritten, saved.weeklyWords),
            sessionsGoalPercent: goalPercent(weekly.sessionsCompleted, saved.weeklySessions),
            revisionsGoalPercent: goalPercent(weekly.revisionsResolved, saved.weeklyRevisions),
            dailyMinutesGoalPercent: goalPercent(Math.floor(weekly.todayActiveSeconds / 60), saved.dailyMinutes),
          },
        },
      });
      this.invalidateProgress(user.id);
      return true;
    } catch {
      this.error.set(uiText("No fue posible guardar tus metas de escritura."));
      return false;
    }
  }

  async getLeaderboard(limit = 50): Promise<{ userId: string; displayName: string; level: number; totalXp: number }[]> {
    try {
      return await this.repository.getLevelLeaderboard(limit);
    } catch {
      return [];
    }
  }

  /** Call after a server-authoritative XP, reward, goal, or profile mutation. */
  invalidateProgress(userId = this.session.user()?.id): void {
    if (!userId) return;
    this.cache.invalidatePrefix(`gamification:${userId}:`);
  }

}

export { formatXp, calculateLevel, findRankForLevel };

function goalPercent(value: number, target: number): number {
  return target > 0 ? Math.min(100, Math.floor((Math.max(0, value) / target) * 100)) : 100;
}
