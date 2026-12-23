import {
  AchievementDefinition,
  EquippedRewards,
  GamificationDashboard,
  GamificationProfileIdentity,
  GamificationProgression,
  RewardKind,
  RewardLibrary,
  TitleDefinition,
  UserAchievement,
  UserGamification,
  UserStats,
  UserTitle,
  WritingGoals,
} from '../../domains/gamification/gamification.models';
import { RewardedWheelResult } from '../../domains/gamification/daily-wheel';

export interface TestCatalogUnlockResult {
  readonly rewardsUnlocked: number;
  readonly mascotEggsReady: number;
  readonly inkBalance: number;
  readonly premiumUntil: string;
}

export abstract class GamificationRepository {
  abstract getProgressionAccess(): Promise<Record<string,unknown>>;
  abstract getGamification(userId: string): Promise<UserGamification | null>;
  abstract getStats(userId: string): Promise<UserStats | null>;
  abstract refreshStats(userId: string): Promise<UserStats>;

  abstract getAchievementDefinitions(): Promise<AchievementDefinition[]>;
  abstract getTitleDefinitions(): Promise<TitleDefinition[]>;

  abstract getUserAchievements(userId: string, definitions?: AchievementDefinition[]): Promise<UserAchievement[]>;

  abstract getUserTitles(userId: string): Promise<UserTitle[]>;
  abstract equipTitle(userId: string, titleId: string | null): Promise<void>;

  abstract getProfileIdentity(userId: string): Promise<GamificationProfileIdentity | null>;
  abstract getDashboard(userId: string): Promise<GamificationDashboard>;
  abstract getProgression(userId: string, days?: number, prefetchedStats?: UserStats | null, prefetchedGamification?: UserGamification | null): Promise<GamificationProgression>;
  abstract getRewardLibrary(userId: string): Promise<RewardLibrary>;
  abstract equipReward(userId: string, kind: RewardKind, rewardId: string | null): Promise<EquippedRewards>;
  /** Manager-only test helper. The server limits it to the calling SUPER_ADMIN. */
  abstract unlockTestCatalog(): Promise<TestCatalogUnlockResult>;
  /** Unspent ad credits. One completed rewarded ad is worth one credit. */
  abstract getCosmeticCredits(): Promise<number>;
  /**
   * Spends credits to unlock a REWARDED_ADS cosmetic and returns the balance
   * left. The server settles the whole thing in one transaction; the client
   * never decides whether the price was met.
   */
  abstract claimRewardedCosmetic(rewardId: string): Promise<number>;
  /**
   * El fin de la ventana del modo aleatorio, o nulo si no hay ninguna abierta.
   *
   * La hora la pone el servidor. Comparar contra el reloj del aparato dejaría
   * que adelantarlo doce horas regalara la tarde entera.
   */
  abstract getRandomThemeWindow(): Promise<string | null>;
  /** Gasta un crédito y abre doce horas. Con una abierta no cobra otra vez. */
  abstract startRandomThemeWindow(): Promise<string | null>;
  /** Apaga el modo aleatorio. No devuelve el crédito: el anuncio ya se vio. */
  abstract stopRandomThemeWindow(): Promise<void>;
  /**
   * Cubre un día perdido con un escudo de racha y devuelve los que quedan.
   *
   * El servidor decide: comprueba el inventario, que el día sea ayer y que
   * haya una racha a la que unirlo. El cliente nunca da por hecho que se pudo.
   */
  abstract useStreakShield(day: string): Promise<number>;

  /** Un callback SSV validado concede exactamente un crédito de giro. */
  abstract rewardedWheelBalance(): Promise<number>;
  /** Consume un crédito validado y recibe el resultado elegido por el servidor. */
  abstract spinRewardedWheel(): Promise<RewardedWheelResult>;
  /** Returns true only for the transaction that first completes the legacy. */
  abstract claimWriterLegendary(): Promise<boolean>;
  abstract updateWritingGoals(userId: string, goals: WritingGoals): Promise<WritingGoals>;
  abstract getLevelLeaderboard(limit?: number): Promise<{ userId: string; displayName: string; level: number; totalXp: number }[]>;
}
