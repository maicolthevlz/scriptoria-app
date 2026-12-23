import {localizedNumberFormat} from '../../shared/i18n/ui-locale';
import {uiText} from '../../shared/i18n/ui-locale';
import { MAX_LEVEL, levelFromXp, xpForLevel as curveXpForLevel } from './xp-model';
export type AchievementCategory = 'WRITING' | 'CHARACTERS' | 'WORLDBUILDING' | 'CONSISTENCY' | 'PRODUCTIVITY' | 'PROJECTS' | 'SECRET' | 'SPECIAL';

export type TitleRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';

export type RewardKind =
  | 'THEME'
  | 'WRITER_STYLE'
  | 'PROFILE_FRAME'
  | 'PROFILE_BACKGROUND'
  | 'BADGE'
  | 'ICON'
  | 'FONT'
  | 'MASCOT_ACCESSORY'
  | 'FEATURE';

/** Fuente editorial de una recompensa. No sustituye su regla de desbloqueo. */
export type RewardOrigin =
  | 'LEVEL'
  | 'ACHIEVEMENT'
  | 'REWARDED_AD'
  | 'ROULETTE'
  | 'PREMIUM'
  | 'FOUNDER'
  | 'EVENT';

export type AmbientEffect =
  | 'none'
  | 'particles'
  | 'stars'
  | 'rain'
  | 'fireflies'
  | 'embers'
  | 'ink_drop'
  | 'cosmic'
  | 'grid';

export type RewardUnlockRule =
  | 'DEFAULT'
  | 'LEVEL'
  | 'ACHIEVEMENT'
  | 'STREAK_DAYS'
  | 'TOTAL_WORDS'
  | 'SESSIONS_COMPLETED'
  | 'CHAPTERS_COMPLETED'
  | 'REVISIONS_RESOLVED'
  /** Se compra desde la boveda con el saldo server-side de Tinta. */
  | 'TINTA'
  /** Se compra con créditos de anuncio, no con progreso de escritura. */
  | 'REWARDED_ADS'
  /** Solo una función server-side puede concederla dentro de la ventana Fundador. */
  | 'FOUNDER'
  /** Colección visual concedida por una suscripción Premium verificada. */
  | 'PREMIUM'
  /** Solo la transacción server-side de la ruleta puede concederla. */
  | 'ROULETTE'
  /** Nivel máximo y maestrías requeridas, comprobados en el servidor. */
  | 'LEGENDARY';

export type GamificationEventType =
  | 'WORD_COUNT_UPDATED'
  | 'ENTITY_CREATED'
  | 'DOCUMENT_CREATED'
  | 'PROJECT_CREATED'
  | 'PROJECT_COMPLETED'
  | 'SCENE_CREATED'
  | 'IDEA_CREATED'
  | 'DAILY_ACTIVITY'
  | 'MEDIA_UPLOADED'
  | 'WRITING_SESSION_COMPLETED'
  | 'WRITING_GOAL_COMPLETED'
  | 'CHAPTER_COMPLETED'
  | 'REVISION_RESOLVED';

export interface AchievementDefinition {
  id: string;
  key: string;
  category: AchievementCategory;
  name: string;
  description: string;
  icon: string;
  xpReward: number;
  conditionType: string;
  conditionValue: number;
  isSecret: boolean;
  sortOrder: number;
  requiredForLegendary: boolean;
}

export interface WriterLegendaryProgress {
  required: number;
  completed: number;
  levelReached: boolean;
  unlocked: boolean;
}

export interface TitleDefinition {
  id: string;
  key: string;
  name: string;
  description: string;
  icon: string;
  rarity: TitleRarity;
  achievementKey: string | null;
  sortOrder: number;
}

export interface UserGamification {
  userId: string;
  totalXp: number;
  level: number;
  equippedTitleId: string | null;
  currentStreak: number;
  bestStreak: number;
  weeklyStreak: number;
  bestWeeklyStreak: number;
  monthlyStreak: number;
  bestMonthlyStreak: number;
  lastActiveDate: string | null;
  /** Escudos de racha disponibles. Uno cada siete días, tres como máximo. */
  streakShields: number;
  /** Estado server-authoritative: nivel 50 más todos los logros requeridos. */
  isWriterLegendary: boolean;
  legendaryUnlockedAt: string | null;
}

export interface UserAchievement {
  userId: string;
  achievementId: string;
  unlockedAt: string;
  achievement?: AchievementDefinition;
}

export interface UserTitle {
  userId: string;
  titleId: string;
  unlockedAt: string;
  title?: TitleDefinition;
}

export interface UserStats {
  userId: string;
  totalWords: number;
  totalProjects: number;
  totalCharacters: number;
  totalLocations: number;
  totalObjects: number;
  totalDocuments: number;
  totalScenes: number;
  totalWorlds: number;
  totalAchievements: number;
  totalStoryThreads: number;
  totalIdeas: number;
  totalMedia: number;
  totalChapters: number;
  totalWritingSessions: number;
  completedWritingSessions: number;
  completedSessionGoals: number;
  totalActiveSeconds: number;
  totalRevisionMarks: number;
  resolvedRevisionMarks: number;
  completedChapters: number;
}

export interface GamificationProfileIdentity {
  displayName: string;
  avatarUrl: string | null;
}

export interface LevelInfo {
  level: number;
  currentXp: number;
  xpForNext: number;
  totalXp: number;
  progressPercent: number;
}

export interface RankInfo {
  rank: number;
  name: string;
  icon: string;
  minLevel: number;
  maxLevel: number;
  description: string;
}

export interface StreakInfo {
  daily: number;
  bestDaily: number;
  weekly: number;
  bestWeekly: number;
  monthly: number;
  bestMonthly: number;
  lastActiveDate: string | null;
  /** Escudos disponibles para cubrir un día perdido. */
  shields: number;
}

export interface GamificationDashboard {
  userGamification: UserGamification;
  levelInfo: LevelInfo;
  rank: RankInfo;
  userStats: UserStats;
  recentAchievements: UserAchievement[];
  streakInfo: StreakInfo;
  nextGoals: GamificationGoal[];
  progression: GamificationProgression;
  legendaryProgress: WriterLegendaryProgress;
}

export interface GamificationGoal {
  id: string;
  category: AchievementCategory;
  name: string;
  description: string;
  icon: string;
  progress: number;
  target: number;
  progressPercent: number;
  type: 'achievement' | 'level' | 'streak' | 'stat';
}

export interface GamificationEvent {
  type: GamificationEventType;
  userId: string;
  projectId?: string;
  entityId?: string;
  amount?: number;
  metadata?: Record<string, unknown>;
}

export interface ActivityDay {
  date: string;
  activityCount: number;
  wordsWritten: number;
  activeSeconds: number;
  sessionsCompleted: number;
  revisionsResolved: number;
  /**
   * El día no se escribió: lo cubrió un escudo.
   *
   * Se distingue en el calendario a propósito. Un día cubierto mantiene la
   * racha, pero pintarlo como un día escrito sería falsear el historial de
   * alguien.
   */
  shielded: boolean;
}

export interface WritingGoals {
  weeklyWords: number;
  weeklySessions: number;
  dailyMinutes: number;
  weeklyRevisions: number;
}

export interface WeeklyProgress {
  periodStart: string;
  periodEnd: string;
  wordsWritten: number;
  activeSeconds: number;
  sessionsCompleted: number;
  activeDays: number;
  revisionsResolved: number;
  todayActiveSeconds: number;
  wordsGoalPercent: number;
  sessionsGoalPercent: number;
  revisionsGoalPercent: number;
  dailyMinutesGoalPercent: number;
}

export interface PersonalRecords {
  /** Based on the bounded dashboard sample, not a lifetime or optimal-hour claim. */
  favoriteHour?: {hour:number|null;sessions:number;atHour:number};
  bestWritingDay: string | null;
  bestDayWords: number;
  longestSessionSeconds: number;
  mostWordsInSession: number;
  bestDailyStreak: number;
  completedChapters: number;
  resolvedRevisions: number;
}

export interface XpHistoryEntry {
  id: string;
  eventType: string;
  xpAmount: number;
  occurredAt: string;
}

export interface RewardDefinition {
  id: string;
  key: string;
  kind: RewardKind;
  name: string;
  description: string;
  icon: string;
  rarity: TitleRarity;
  unlockRule: RewardUnlockRule;
  unlockValue: number;
  unlockAchievementKey: string | null;
  config: Readonly<Record<string, unknown>>;
  previewAssetKey: string | null;
  sortOrder: number;
  origin: RewardOrigin;
  requirement: string | null;
  isPermanent: boolean;
  availableFrom: string | null;
  availableUntil: string | null;
}

export interface UserReward {
  userId: string;
  rewardId: string;
  unlockedAt: string;
  expiresAt: string | null;
  reward?: RewardDefinition;
  acquisition?: {method:'TINTA';price:number;at:string};
  acquisitionSource?: string;
}

export interface EquippedRewards {
  userId: string;
  themeId: string | null;
  writerStyleId: string | null;
  profileFrameId: string | null;
  profileBackgroundId: string | null;
  badgeId: string | null;
  iconId: string | null;
  fontId: string | null;
  updatedAt: string | null;
}

export interface RewardLibrary {
  unlockProgress?: Readonly<Record<string, import('./unlock-progress').UnlockProgress>>;
  definitions: RewardDefinition[];
  unlocked: UserReward[];
  equipped: EquippedRewards;
}

export interface GamificationProgression {
  activityDays: ActivityDay[];
  weekly: WeeklyProgress;
  records: PersonalRecords;
  goals: WritingGoals;
  xpHistory: XpHistoryEntry[];
  rewards: RewardLibrary;
}

export const DEFAULT_WRITING_GOALS: Readonly<WritingGoals> = {
  weeklyWords: 3000,
  weeklySessions: 3,
  dailyMinutes: 20,
  weeklyRevisions: 2,
};

export const EMPTY_EQUIPPED_REWARDS: Readonly<EquippedRewards> = {
  userId: '',
  themeId: null,
  writerStyleId: null,
  profileFrameId: null,
  profileBackgroundId: null,
  badgeId: null,
  iconId: null,
  fontId: null,
  updatedAt: null,
};

/**
 * The writer's ascent, told in Spanish and in one voice: from copying words to
 * becoming the guiding star the brand is named for.
 *
 * Names and icons are presentation only — `rank`, `minLevel` and `maxLevel` are
 * the contract with `findRankForLevel()` and must not drift. Every icon is
 * distinct so a rank reads by shape before it reads by text.
 */
export const RANK_DEFINITIONS: RankInfo[] = [
  { rank: 1, name: 'Aprendiz', icon: 'seedling', minLevel: 1, maxLevel: 2, get description(){return uiText("Copias tus primeras palabras. Todo scriptorium empieza aquí.");} },
  { rank: 2, name: 'Escriba', icon: 'pen-line', minLevel: 3, maxLevel: 5, get description(){return uiText("La pluma ya obedece. Escribes sin pensar en la pluma.");} },
  { rank: 3, name: 'Narrador', icon: 'book-open', minLevel: 6, maxLevel: 9, get description(){return uiText("Ya no transcribes: cuentas. La voz es tuya.");} },
  { rank: 4, name: 'Fabulista', icon: 'quote', minLevel: 10, maxLevel: 14, get description(){return uiText("Inventas lo que nadie te dictó. Las fábulas nacen de ti.");} },
  { rank: 5, name: 'Cronista', icon: 'scroll-text', minLevel: 15, maxLevel: 19, get description(){return uiText("Registras tu mundo con rigor. Lo que escribes queda.");} },
  { rank: 6, name: 'Urdidor', icon: 'layers', minLevel: 20, maxLevel: 24, get description(){return uiText("Tramas hilos que solo tú ves converger.");} },
  { rank: 7, name: 'Arquiescriba', icon: 'library', minLevel: 25, maxLevel: 29, get description(){return uiText("Gobiernas tu propio scriptorium. Otros seguirían tu mano.");} },
  { rank: 8, name: 'Custodio del Canon', icon: 'shield-check', minLevel: 30, maxLevel: 34, get description(){return uiText("Guardas la coherencia de todo lo que has creado.");} },
  { rank: 9, name: 'Demiurgo', icon: 'orbit', minLevel: 35, maxLevel: 39, get description(){return uiText("No escribes mundos: los pones en movimiento.");} },
  { rank: 10, name: 'Astrógrafo', icon: 'sparkles', minLevel: 40, maxLevel: 49, get description(){return uiText("Cartografías constelaciones enteras de historias.");} },
  { rank: 11, name: 'Estrella Guía', icon: 'star', minLevel: MAX_LEVEL, maxLevel: MAX_LEVEL, get description(){return uiText("Eres el origen. De ti parten las historias de otros.");} },
];

export function findRankForLevel(level: number): RankInfo {
  const exact = RANK_DEFINITIONS.find(r => level >= r.minLevel && level <= r.maxLevel);
  if (exact) return exact;
  // Los perfiles antiguos podían superar la cima antes de que el contrato se
  // fijara en 50. Nunca deben volver visualmente a Aprendiz por ese dato: se
  // muestran en el rango máximo mientras la migración reconcilia su nivel.
  return level > MAX_LEVEL ? RANK_DEFINITIONS[RANK_DEFINITIONS.length - 1]! : RANK_DEFINITIONS[0]!;
}

/**
 * El coste de un nivel.
 *
 * Delega en xp-model, que es la única definición de la curva y la misma que
 * calcula gamification_level_for_xp en la base. Dos fórmulas para lo mismo
 * significaba que el sello de subida saltara en un sitio y no en el otro.
 */
export function xpForLevel(level: number): number {
  return curveXpForLevel(level);
}

export function calculateLevel(totalXp: number): LevelInfo {
  const progress = levelFromXp(totalXp);
  return {
    level: progress.level,
    currentXp: progress.intoLevel,
    xpForNext: progress.levelCost,
    totalXp,
    progressPercent: Math.floor(progress.ratio * 100),
  };
}

/**
 * Neutral visual weight for an achievement seal. Deliberately NOT a rarity:
 * the data model has no rarity for achievements, and inventing one would imply
 * a product rule that does not exist. This only decides how much presence a
 * seal gets, derived from the `xpReward` already seeded.
 *
 * Thresholds follow the real distribution of the 46 seeded achievements, whose
 * rewards cluster at 10–50, then 75–150, then 200–1000.
 */
export type AchievementVisualTier = 'basico' | 'destacado' | 'excepcional';

export function achievementVisualTier(xpReward: number): AchievementVisualTier {
  if (!Number.isFinite(xpReward) || xpReward <= 0) return 'basico';
  if (xpReward >= 200) return 'excepcional';
  if (xpReward > 50) return 'destacado';
  return 'basico';
}

export function formatXp(value: number): string {
  return localizedNumberFormat().format(Math.max(0, value));
}
