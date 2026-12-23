import { Injectable } from '@angular/core';
import { supabase } from '../../core/services';
import {
  ActivityDay,
  AchievementDefinition,
  DEFAULT_WRITING_GOALS,
  EMPTY_EQUIPPED_REWARDS,
  EquippedRewards,
  GamificationDashboard,
  GamificationProfileIdentity,
  GamificationProgression,
  RewardDefinition,
  RewardKind,
  RewardLibrary,
  TitleDefinition,
  UserAchievement,
  UserGamification,
  UserReward,
  UserStats,
  UserTitle,
  WritingGoals,
  XpHistoryEntry,
  calculateLevel,
  findRankForLevel,
} from '../../domains/gamification/gamification.models';
import { inferRewardOrigin } from '../../domains/gamification/reward-presentation';
import { readProgressionCache, writeProgressionCache } from '../../domains/gamification/progression-offline-cache';
import { RewardedWheelResult, WheelPrizeType } from '../../domains/gamification/daily-wheel';
import {
  ActivitySnapshot,
  RevisionSnapshot,
  WritingSessionSnapshot,
  buildGamificationProgression,
  normalizeWritingGoals,
} from '../../domains/gamification/gamification-progress';
import { GamificationRepository, TestCatalogUnlockResult } from '../repositories/gamification.repository';
import { ProfileSettingsRepository } from '../repositories/profile-settings.repository';

interface GamificationRow {
  user_id: string;
  total_xp: number;
  level: number;
  equipped_title_id: string | null;
  current_streak: number;
  best_streak: number;
  weekly_streak: number;
  best_weekly_streak: number;
  monthly_streak: number;
  best_monthly_streak: number;
  last_active_date: string | null;
  streak_shields: number | null;
  is_writer_legendary?: boolean | null;
  legendary_unlocked_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface StatsRow {
  user_id: string;
  total_words: number;
  total_projects: number;
  total_characters: number;
  total_locations: number;
  total_objects: number;
  total_documents: number;
  total_scenes: number;
  total_worlds: number;
  total_achievements: number;
  total_story_threads: number;
  total_ideas: number;
  total_media: number;
  total_chapters: number;
  total_writing_sessions?: number;
  completed_writing_sessions?: number;
  completed_session_goals?: number;
  total_active_seconds?: number;
  total_revision_marks?: number;
  resolved_revision_marks?: number;
  completed_chapters?: number;
  updated_at: string;
}

interface AchievementRow {
  id: string;
  key: string;
  category: string;
  name: string;
  description: string;
  icon: string;
  xp_reward: number;
  condition_type: string;
  condition_value: number;
  is_secret: boolean;
  sort_order: number;
  required_for_legendary?: boolean | null;
  created_at: string;
}

interface TitleRow {
  id: string;
  key: string;
  name: string;
  description: string;
  icon: string;
  rarity: string;
  achievement_key: string | null;
  sort_order: number;
  created_at: string;
}

interface UserAchievementRow {
  user_id: string;
  achievement_id: string;
  unlocked_at: string;
}

interface UserTitleRow {
  user_id: string;
  title_id: string;
  unlocked_at: string;
}

interface ActivityDayRow {
  activity_date: string;
  activity_count: number;
  /** Ausente mientras la migración del escudo no esté aplicada. */
  is_shield?: boolean | null;
}

interface WritingSessionRow {
  id: string;
  status: WritingSessionSnapshot['status'];
  words_written: number;
  active_seconds: number;
  started_at: string;
  ended_at: string | null;
}

interface RevisionRow {
  id: string;
  status: RevisionSnapshot['status'];
  resolved_at: string | null;
}

interface GoalRow {
  user_id: string;
  weekly_words: number;
  weekly_sessions: number;
  daily_minutes: number;
  weekly_revisions: number;
  updated_at: string;
}

interface RewardRow {
  id: string;
  key: string;
  kind: string;
  name: string;
  description: string;
  icon: string;
  rarity: string;
  unlock_rule: string;
  unlock_value: number;
  unlock_achievement_key: string | null;
  config: unknown;
  preview_asset_key: string | null;
  sort_order: number;
  origin?: string;
  requirement_text?: string | null;
  is_permanent?: boolean;
  available_from?: string | null;
  available_until?: string | null;
}

interface UserRewardRow {
  user_id: string;
  reward_id: string;
  unlocked_at: string;
  expires_at?: string | null;
  acquisition_source?:string|null;
}

interface UserCosmeticsRow {
  user_id: string;
  equipped_theme_id: string | null;
  equipped_writer_style_id: string | null;
  equipped_profile_frame_id: string | null;
  equipped_profile_background_id: string | null;
  equipped_badge_id: string | null;
  equipped_icon_id: string | null;
  equipped_font_id: string | null;
  updated_at: string;
}

interface XpEventRow {
  id: string;
  event_type: string;
  xp_amount: number;
  occurred_at: string;
}

function mapGamification(row: GamificationRow): UserGamification {
  return {
    userId: row.user_id,
    totalXp: row.total_xp,
    level: row.level,
    equippedTitleId: row.equipped_title_id,
    currentStreak: row.current_streak,
    bestStreak: row.best_streak,
    weeklyStreak: row.weekly_streak,
    bestWeeklyStreak: row.best_weekly_streak,
    monthlyStreak: row.monthly_streak,
    bestMonthlyStreak: row.best_monthly_streak,
    lastActiveDate: row.last_active_date,
    // Nulo mientras la migración del escudo no esté aplicada: sin escudos se
    // sigue pudiendo escribir, y la interfaz simplemente no ofrece recuperar.
    streakShields: Math.max(0, Number(row.streak_shields ?? 0)),
    isWriterLegendary: row.is_writer_legendary === true,
    legendaryUnlockedAt: row.legendary_unlocked_at ?? null,
  };
}

function mapStats(row: StatsRow): UserStats {
  return {
    userId: row.user_id,
    totalWords: row.total_words,
    totalProjects: row.total_projects,
    totalCharacters: row.total_characters,
    totalLocations: row.total_locations,
    totalObjects: row.total_objects,
    totalDocuments: row.total_documents,
    totalScenes: row.total_scenes,
    totalWorlds: row.total_worlds,
    totalAchievements: row.total_achievements,
    totalStoryThreads: row.total_story_threads,
    totalIdeas: row.total_ideas,
    totalMedia: row.total_media,
    totalChapters: row.total_chapters,
    totalWritingSessions: row.total_writing_sessions ?? 0,
    completedWritingSessions: row.completed_writing_sessions ?? 0,
    completedSessionGoals: row.completed_session_goals ?? 0,
    totalActiveSeconds: row.total_active_seconds ?? 0,
    totalRevisionMarks: row.total_revision_marks ?? 0,
    resolvedRevisionMarks: row.resolved_revision_marks ?? 0,
    completedChapters: row.completed_chapters ?? 0,
  };
}

function mapAchievement(row: AchievementRow): AchievementDefinition {
  return {
    id: row.id,
    key: row.key,
    category: row.category as AchievementDefinition['category'],
    name: row.name,
    description: row.description,
    icon: row.icon,
    xpReward: row.xp_reward,
    conditionType: row.condition_type,
    conditionValue: row.condition_value,
    isSecret: row.is_secret,
    sortOrder: row.sort_order,
    requiredForLegendary: row.required_for_legendary === true,
  };
}

function mapTitle(row: TitleRow): TitleDefinition {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    icon: row.icon,
    rarity: row.rarity as TitleDefinition['rarity'],
    achievementKey: row.achievement_key,
    sortOrder: row.sort_order,
  };
}

function mapUserAchievement(row: UserAchievementRow, achievement?: AchievementDefinition): UserAchievement {
  return { userId: row.user_id, achievementId: row.achievement_id, unlockedAt: row.unlocked_at, achievement };
}

function mapUserTitle(row: UserTitleRow, title?: TitleDefinition): UserTitle {
  return { userId: row.user_id, titleId: row.title_id, unlockedAt: row.unlocked_at, title };
}

function mapReward(row: RewardRow): RewardDefinition {
  return {
    id: row.id,
    key: row.key,
    kind: row.kind as RewardDefinition['kind'],
    name: row.name,
    description: row.description,
    icon: row.icon,
    rarity: row.rarity as RewardDefinition['rarity'],
    unlockRule: row.unlock_rule as RewardDefinition['unlockRule'],
    unlockValue: row.unlock_value,
    unlockAchievementKey: row.unlock_achievement_key,
    config: isRecord(row.config) ? row.config : {},
    previewAssetKey: row.preview_asset_key,
    sortOrder: row.sort_order,
    origin: inferRewardOrigin({
      origin: row.origin,
      key: row.key,
      unlockRule: row.unlock_rule as RewardDefinition['unlockRule'],
    }),
    requirement: row.requirement_text ?? null,
    isPermanent: row.is_permanent ?? true,
    availableFrom: row.available_from ?? null,
    availableUntil: row.available_until ?? null,
  };
}

function mapEquippedRewards(row: UserCosmeticsRow | null, userId: string): EquippedRewards {
  if (!row) return { ...EMPTY_EQUIPPED_REWARDS, userId };
  return {
    userId: row.user_id,
    themeId: row.equipped_theme_id,
    writerStyleId: row.equipped_writer_style_id,
    profileFrameId: row.equipped_profile_frame_id,
    profileBackgroundId: row.equipped_profile_background_id,
    badgeId: row.equipped_badge_id,
    iconId: row.equipped_icon_id,
    fontId: row.equipped_font_id,
    updatedAt: row.updated_at,
  };
}

function mapGoals(row: GoalRow | null): WritingGoals {
  if (!row) return { ...DEFAULT_WRITING_GOALS };
  return normalizeWritingGoals({
    weeklyWords: row.weekly_words,
    weeklySessions: row.weekly_sessions,
    dailyMinutes: row.daily_minutes,
    weeklyRevisions: row.weekly_revisions,
  });
}

@Injectable({ providedIn: 'root' })
export class SupabaseGamificationRepository extends GamificationRepository {
  async getProgressionAccess():Promise<Record<string,unknown>> {
    const session=await supabase.auth.getSession();
    const userId=session.data.session?.user.id;
    if(typeof navigator!=='undefined' && !navigator.onLine){
      const cached=userId && typeof localStorage!=='undefined' ? readProgressionCache(localStorage,userId) : null;
      if(cached)return cached;
      throw new Error('progression_offline_snapshot_unavailable');
    }
    const {data,error}=await supabase.rpc('get_my_progression_access');
    if(error)throw error;
    if(!data || typeof data!=='object' || Array.isArray(data))throw new Error('invalid_progression');
    const snapshot=data as Record<string,unknown>;
    if(userId && typeof localStorage!=='undefined')writeProgressionCache(localStorage,userId,snapshot);
    return snapshot;
  }
  constructor(private readonly profileSettings: ProfileSettingsRepository) { super(); }

  async getGamification(userId: string): Promise<UserGamification | null> {
    const { data, error } = await supabase.from('user_gamification').select('*').eq('user_id', userId).single();
    if (error) {
      if (error.code === 'PGRST116') return null;
      throw error;
    }
    return mapGamification(data as GamificationRow);
  }

  async getStats(userId: string): Promise<UserStats | null> {
    const { data, error } = await supabase.from('user_stats').select('*').eq('user_id', userId).single();
    if (error) {
      if (error.code === 'PGRST116') return null;
      throw error;
    }
    return mapStats(data as StatsRow);
  }

  async refreshStats(userId: string): Promise<UserStats> {
    await this.assertCurrentUser(userId);
    // One transaction: intermediate stats cannot escape between the legacy RPCs.
    const rewardsRefresh = await supabase.rpc('sync_my_gamification');
    if (rewardsRefresh.error) throw rewardsRefresh.error;
    if (!rewardsRefresh.data) throw new Error('Supabase no devolvió las estadísticas actualizadas.');
    return mapStats(rewardsRefresh.data as StatsRow);
  }

  async getAchievementDefinitions(): Promise<AchievementDefinition[]> {
    const { data, error } = await supabase.from('achievement_definitions').select('*').order('sort_order');
    if (error) throw error;
    return (data as AchievementRow[]).map(mapAchievement);
  }

  async getTitleDefinitions(): Promise<TitleDefinition[]> {
    const { data, error } = await supabase.from('title_definitions').select('*').order('sort_order');
    if (error) throw error;
    return (data as TitleRow[]).map(mapTitle);
  }

  async getUserAchievements(userId: string, definitions?: AchievementDefinition[]): Promise<UserAchievement[]> {
    const resolvedDefinitions = definitions ?? await this.getAchievementDefinitions();
    const { data: achievementsData, error: achievementsError } = await supabase
      .from('user_achievements')
      .select('*')
      .eq('user_id', userId)
      .order('unlocked_at', { ascending: false });
    if (achievementsError) throw achievementsError;
    const defMap = new Map(resolvedDefinitions.map(d => [d.id, d]));
    return (achievementsData as UserAchievementRow[]).map(row => mapUserAchievement(row, defMap.get(row.achievement_id)));
  }

  async getUserTitles(userId: string): Promise<UserTitle[]> {
    const [titlesResult, definitionsResult] = await Promise.all([
      supabase.from('user_titles').select('*').eq('user_id', userId).order('unlocked_at', { ascending: false }),
      this.getTitleDefinitions(),
    ]);
    if (titlesResult.error) throw titlesResult.error;
    const defMap = new Map(definitionsResult.map(d => [d.id, d]));
    return (titlesResult.data as UserTitleRow[]).map(row => mapUserTitle(row, defMap.get(row.title_id)));
  }

  async equipTitle(userId: string, titleId: string | null): Promise<void> {
    await this.assertCurrentUser(userId);
    const { error } = await supabase.rpc('equip_my_gamification_title', {
      target_title_id: titleId,
    });
    if (error) throw error;
  }

  async getProfileIdentity(userId: string): Promise<GamificationProfileIdentity | null> {
    await this.assertCurrentUser(userId);
    const profile = await this.profileSettings.getProfile(userId);
    if (!profile) return null;
    return {
      displayName: profile.displayName.trim(),
      avatarUrl: profile.avatarUrl,
    };
  }

  async getDashboard(userId: string): Promise<GamificationDashboard> {
    // Loading the dashboard is also the safe synchronization point. The RPC
    // is idempotent, so retries cannot grant the same achievement XP twice.
    await this.refreshStats(userId);
    const allDefinitions = await this.getAchievementDefinitions();
    const [gamification, stats, userAchievements] = await Promise.all([
      this.getGamification(userId),
      this.getStats(userId),
      this.getUserAchievements(userId, allDefinitions),
    ]);
    const progression = await this.getProgression(userId, 84, stats, gamification);

    const g = gamification ?? {
      userId, totalXp: 0, level: 1, equippedTitleId: null,
      currentStreak: 0, bestStreak: 0, weeklyStreak: 0, bestWeeklyStreak: 0,
      monthlyStreak: 0, bestMonthlyStreak: 0, lastActiveDate: null,
      streakShields: 0,
      isWriterLegendary: false,
      legendaryUnlockedAt: null,
    };
    const s = stats ?? {
      userId, totalWords: 0, totalProjects: 0, totalCharacters: 0, totalLocations: 0,
      totalObjects: 0, totalDocuments: 0, totalScenes: 0, totalWorlds: 0,
      totalAchievements: 0, totalStoryThreads: 0, totalIdeas: 0, totalMedia: 0, totalChapters: 0,
      totalWritingSessions: 0, completedWritingSessions: 0, totalActiveSeconds: 0,
      completedSessionGoals: 0, totalRevisionMarks: 0, resolvedRevisionMarks: 0, completedChapters: 0,
    };

    const levelInfo = calculateLevel(g.totalXp);
    const rank = findRankForLevel(g.level);

    const unlockedKeys = new Set(userAchievements.map(a => a.achievement?.key).filter(Boolean));
    const legendaryRequired = allDefinitions.filter(definition => definition.requiredForLegendary);
    const legendaryCompleted = legendaryRequired.filter(definition => unlockedKeys.has(definition.key)).length;

    const nextGoals = allDefinitions
      .filter(d => !unlockedKeys.has(d.key) && !d.conditionType.startsWith('secret_') && !d.conditionType.startsWith('special_'))
      .slice(0, 5)
      .map(d => {
        const currentValue = this.currentValueForCondition(d.conditionType, s, g);
        return {
          id: d.id,
          category: d.category,
          name: d.name,
          description: d.description,
          icon: d.icon,
          progress: currentValue,
          target: d.conditionValue,
          progressPercent: Math.min(100, Math.floor((currentValue / d.conditionValue) * 100)),
          type: 'achievement' as const,
        };
      });

    return {
      userGamification: g,
      levelInfo,
      rank,
      userStats: s,
      recentAchievements: userAchievements.slice(0, 5),
      streakInfo: {
        daily: g.currentStreak,
        bestDaily: g.bestStreak,
        weekly: g.weeklyStreak,
        bestWeekly: g.bestWeeklyStreak,
        monthly: g.monthlyStreak,
        bestMonthly: g.bestMonthlyStreak,
        lastActiveDate: g.lastActiveDate,
        shields: g.streakShields,
      },
      nextGoals,
      progression,
      legendaryProgress: {
        required: legendaryRequired.length,
        completed: legendaryCompleted,
        levelReached: g.level >= 50,
        unlocked: g.isWriterLegendary,
      },
    };
  }

  async getProgression(userId: string, days = 84, prefetchedStats?: UserStats | null, prefetchedGamification?: UserGamification | null): Promise<GamificationProgression> {
    await this.assertCurrentUser(userId);
    const safeDays = Math.min(366, Math.max(28, Math.round(days)));
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - safeDays);
    const sinceDate = since.toISOString().slice(0, 10);
    const sinceTimestamp = since.toISOString();

    const [
      activityResult,
      sessionsResult,
      revisionsResult,
      goalsResult,
      xpHistoryResult,
      rewards,
      stats,
      gamification,
    ] = await Promise.all([
      supabase
        .from('user_activity_days')
        // `*` y no la lista de columnas: `is_shield` solo existe después de la
        // migración del escudo, y pedirla por nombre antes tumbaría el panel
        // entero con un error de columna desconocida.
        .select('*')
        .eq('user_id', userId)
        .gte('activity_date', sinceDate)
        .order('activity_date'),
      supabase
        .from('writing_sessions')
        .select('id,status,words_written,active_seconds,started_at,ended_at')
        .eq('user_id', userId)
        .gte('started_at', sinceTimestamp)
        .order('started_at')
        .limit(5000),
      supabase
        .from('document_revision_marks')
        .select('id,status,resolved_at')
        .eq('created_by', userId)
        .eq('status', 'RESOLVED')
        .gte('resolved_at', sinceTimestamp)
        .order('resolved_at')
        .limit(5000),
      supabase.from('user_writing_goals').select('*').eq('user_id', userId).maybeSingle(),
      supabase
        .from('gamification_xp_events')
        .select('id,event_type,xp_amount,occurred_at')
        .eq('user_id', userId)
        .order('occurred_at', { ascending: false })
        .limit(30),
      this.getRewardLibrary(userId),
      prefetchedStats !== undefined ? prefetchedStats : this.getStats(userId),
      prefetchedGamification !== undefined ? prefetchedGamification : this.getGamification(userId),
    ]);

    if (activityResult.error) throw activityResult.error;
    if (sessionsResult.error) throw sessionsResult.error;
    if (revisionsResult.error) throw revisionsResult.error;
    if (goalsResult.error) throw goalsResult.error;
    if (xpHistoryResult.error) throw xpHistoryResult.error;

    return buildGamificationProgression({
      activity: ((activityResult.data ?? []) as ActivityDayRow[]).map<ActivitySnapshot>(row => ({
        date: row.activity_date,
        activityCount: row.activity_count,
        shielded: row.is_shield === true,
      })),
      sessions: ((sessionsResult.data ?? []) as WritingSessionRow[]).map<WritingSessionSnapshot>(row => ({
        id: row.id,
        status: row.status,
        wordsWritten: row.words_written,
        activeSeconds: row.active_seconds,
        startedAt: row.started_at,
        endedAt: row.ended_at,
      })),
      revisions: ((revisionsResult.data ?? []) as RevisionRow[]).map<RevisionSnapshot>(row => ({
        id: row.id,
        status: row.status,
        resolvedAt: row.resolved_at,
      })),
      goals: mapGoals(goalsResult.data as GoalRow | null),
      completedChapters: stats?.completedChapters ?? 0,
      bestDailyStreak: gamification?.bestStreak ?? 0,
      xpHistory: ((xpHistoryResult.data ?? []) as XpEventRow[]).map<XpHistoryEntry>(row => ({
        id: row.id,
        eventType: row.event_type,
        xpAmount: row.xp_amount,
        occurredAt: row.occurred_at,
      })),
      rewards,
    });
  }

  async getRewardLibrary(userId: string): Promise<RewardLibrary> {
    try{const library=await this.loadRewardLibrary(userId);const {cacheRewardInventory}=await import('../../domains/gamification/reward-inventory-cache');cacheRewardInventory(userId,library);return library;}
    catch(error){
      const session=await supabase.auth.getSession();
      const offline=typeof navigator!=='undefined'&&navigator.onLine===false;
      if(session.data.session?.user.id===userId&&(offline||/network|fetch|offline/iu.test(String((error as {message?:string})?.message??'')))){
        const {cachedRewardInventory}=await import('../../domains/gamification/reward-inventory-cache');const cached=cachedRewardInventory(userId);if(cached)return cached;
      }throw error;
    }
  }
  private async loadRewardLibrary(userId:string):Promise<RewardLibrary>{
    await this.assertCurrentUser(userId);
    // Reconcile existing grants before reading inventory. This RPC has no
    // caller-supplied actor and never accepts client levels/balances.
    const progressResult=await supabase.rpc('get_my_unlock_progress');
    if(progressResult.error)throw progressResult.error;
    const {parseUnlockProgress}=await import('../../domains/gamification/unlock-progress');
    const unlockProgress=parseUnlockProgress(progressResult.data,userId);
    // Restores permanent theme/background choices after a timed wheel reward.
    // The client still filters expired rows, so a slow reconciliation can
    // never flash an expired cosmetic back onto the document.
    await supabase.rpc('reconcile_my_temporary_rewards');
    const [definitionsResult, unlockedResult, equippedResult, acquisitionsResult] = await Promise.all([
      supabase.from('reward_definitions').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('user_rewards').select('*').eq('user_id', userId).order('unlocked_at', { ascending: false }),
      supabase.from('user_cosmetics').select('*').eq('user_id', userId).maybeSingle(),
      supabase.rpc('get_my_reward_acquisitions'),
    ]);
    if (definitionsResult.error) throw definitionsResult.error;
    if (unlockedResult.error) throw unlockedResult.error;
    if (equippedResult.error) throw equippedResult.error;
    if(acquisitionsResult.error)throw acquisitionsResult.error;
    const receipts=new Map<string,{method:'TINTA';price:number;at:string}>();
    if(Array.isArray(acquisitionsResult.data))for(const row of acquisitionsResult.data){
      if(row && typeof row.rewardId==='string' && typeof row.price==='number' && row.price>0 && typeof row.at==='string')
        receipts.set(row.rewardId,{method:'TINTA',price:row.price,at:row.at});
    }
    const definitions = ((definitionsResult.data ?? []) as RewardRow[]).map(mapReward);
    const definitionById = new Map(definitions.map(definition => [definition.id, definition]));
    const unlocked = ((unlockedResult.data ?? []) as UserRewardRow[])
      .filter(row=>row.user_id===userId && unlockProgress[row.reward_id]?.owned===true)
      .map<UserReward>(row => ({
      userId: row.user_id,
      rewardId: row.reward_id,
      unlockedAt: row.unlocked_at,
      expiresAt: row.expires_at ?? null,
      reward: definitionById.get(row.reward_id),
      acquisition: receipts.get(row.reward_id),
      acquisitionSource:row.acquisition_source??undefined,
    }));
    return {
      definitions,
      unlocked,
      unlockProgress,
      equipped: mapEquippedRewards(equippedResult.data as UserCosmeticsRow | null, userId),
    };
  }

  async equipReward(userId: string, kind: RewardKind, rewardId: string | null): Promise<EquippedRewards> {
    await this.assertCurrentUser(userId);
    const { data, error } = await supabase.rpc('equip_my_gamification_reward', {
      target_kind: kind,
      target_reward_id: rewardId,
    });
    if (error) throw error;
    if (!data) throw new Error('Supabase no confirmó la personalización equipada.');
    return mapEquippedRewards(data as UserCosmeticsRow, userId);
  }

  override async unlockTestCatalog(): Promise<TestCatalogUnlockResult> {
    const { data, error } = await supabase.rpc('unlock_my_test_catalog');
    if (error) throw error;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Supabase no confirmó el catálogo de pruebas.');
    }
    const result = data as Record<string, unknown>;
    const premiumUntil = typeof result['premiumUntil'] === 'string' ? result['premiumUntil'] : '';
    if (!premiumUntil) throw new Error('Supabase no devolvió la vigencia Premium de pruebas.');
    return {
      rewardsUnlocked: Number(result['rewardsUnlocked'] ?? 0),
      mascotEggsReady: Number(result['mascotEggsReady'] ?? result['mascotsUnlocked'] ?? 0),
      inkBalance: Number(result['inkBalance'] ?? 0),
      premiumUntil,
    };
  }

  async getCosmeticCredits(): Promise<number> {
    const { data, error } = await supabase.rpc('rewarded_balance', {
      target_type: 'COSMETIC_CREDITS',
    });
    if (error) throw error;
    return Number(data ?? 0);
  }

  async claimRewardedCosmetic(rewardId: string): Promise<number> {
    const { data, error } = await supabase.rpc('claim_rewarded_cosmetic', {
      target_reward_id: rewardId,
    });
    // `insufficient_credits` is the server refusing, not a fault: the caller
    // turns it into "watch another ad" rather than an error banner.
    if (error) throw error;
    return Number(data ?? 0);
  }

  async getRandomThemeWindow(): Promise<string | null> {
    const { data, error } = await supabase.rpc('random_theme_window');
    if (error) throw error;
    return typeof data === 'string' ? data : null;
  }

  async startRandomThemeWindow(): Promise<string | null> {
    const { data, error } = await supabase.rpc('start_random_theme_window');
    // `insufficient_credits` no es una avería: es el servidor diciendo «ve
    // otro anuncio». Quien llama lo convierte en eso, no en un error rojo.
    if (error) throw error;
    return typeof data === 'string' ? data : null;
  }

  async stopRandomThemeWindow(): Promise<void> {
    const { error } = await supabase.rpc('stop_random_theme_window');
    if (error) throw error;
  }

  /**
   * Gasta un escudo en el día indicado.
   *
   * Los errores del servidor son decisiones, no fallos: `no_shields`,
   * `shield_window`, `day_already_counted` y `nothing_to_join` significan que
   * no procedía, y quien llama los traduce a una frase en vez de a un error.
   */
  async useStreakShield(day: string): Promise<number> {
    const { data, error } = await supabase.rpc('use_streak_shield', { target_date: day });
    if (error) throw error;
    return Math.max(0, Number(data ?? 0));
  }

  async rewardedWheelBalance(): Promise<number> {
    const { data, error } = await supabase.rpc('rewarded_balance', { target_type: 'WHEEL_SPIN' });
    if (error) throw error;
    return Number(data ?? 0);
  }

  async spinRewardedWheel(): Promise<RewardedWheelResult> {
    const { data, error } = await supabase.rpc('spin_rewarded_wheel');
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('El servidor no devolvió el resultado del giro.');
    const result = row as {
      spin_id: string; prize_key: string; prize_type: string; label: string;
      amount: number; reward_id: string | null; expires_at: string | null;
      duplicate_compensation_xp: number;
    };
    return {
      spinId: String(result.spin_id),
      prizeKey: String(result.prize_key),
      prizeType: result.prize_type as WheelPrizeType,
      label: String(result.label),
      amount: Number(result.amount ?? 0),
      rewardId: result.reward_id ? String(result.reward_id) : null,
      expiresAt: result.expires_at ? String(result.expires_at) : null,
      duplicateCompensationXp: Number(result.duplicate_compensation_xp ?? 0),
    };
  }

  async claimWriterLegendary(): Promise<boolean> {
    const { data, error } = await supabase.rpc('claim_my_writer_legendary');
    if (error) throw error;
    return data === true;
  }

  async updateWritingGoals(userId: string, goals: WritingGoals): Promise<WritingGoals> {
    await this.assertCurrentUser(userId);
    const normalized = normalizeWritingGoals(goals);
    const { data, error } = await supabase.rpc('set_my_writing_goals', {
      target_weekly_words: normalized.weeklyWords,
      target_weekly_sessions: normalized.weeklySessions,
      target_daily_minutes: normalized.dailyMinutes,
      target_weekly_revisions: normalized.weeklyRevisions,
    });
    if (error) throw error;
    if (!data) throw new Error('Supabase no confirmó las metas de escritura.');
    return mapGoals(data as GoalRow);
  }

  async getLevelLeaderboard(limit = 50): Promise<{ userId: string; displayName: string; level: number; totalXp: number }[]> {
    // Scriptoria is private by default and has no public/opt-in profile flag.
    // Returning no global ranking avoids weakening RLS or exposing identities.
    void limit;
    return [];
  }

  private currentValueForCondition(conditionType: string, stats: UserStats, g: UserGamification): number {
    const map: Record<string, number> = {
      words_written: stats.totalWords,
      characters_created: stats.totalCharacters,
      locations_created: stats.totalLocations,
      documents_created: stats.totalDocuments,
      chapters_created: stats.totalChapters,
      scenes_created: stats.totalScenes,
      projects_created: stats.totalProjects,
      worlds_created: stats.totalWorlds,
      ideas_created: stats.totalIdeas,
      streak_days: g.currentStreak,
      story_threads_created: stats.totalStoryThreads,
      objects_created: stats.totalObjects,
      media_uploaded: stats.totalMedia,
      sessions_completed: stats.completedWritingSessions,
      session_goals_completed: stats.completedSessionGoals,
      active_minutes: Math.floor(stats.totalActiveSeconds / 60),
      revisions_resolved: stats.resolvedRevisionMarks,
      chapters_completed: stats.completedChapters,
      // Completion is evaluated only on the server from projects.progress.
      // It cannot be reconstructed from the public aggregate model.
      projects_completed: 0,
      worldbuilding_entities: stats.totalLocations + stats.totalObjects + stats.totalWorlds,
    };
    return map[conditionType] ?? 0;
  }

  private async assertCurrentUser(userId: string): Promise<void> {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!data.user || data.user.id !== userId) {
      throw new Error('La sesión no corresponde al usuario solicitado.');
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
