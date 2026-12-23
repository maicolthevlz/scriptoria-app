/* ═══════════════════════════════════════════════════════════════════
   SCRIPTORIA — Contexto de retos (composición pura)

   Une la foto del proyecto con la de gamificación y produce el
   `ChallengeContext` que consume el motor. Sin red, sin Angular: la única
   entrada variable es `now`, que se inyecta para poder probar el paso de
   los días sin esperar a que pasen.
   ═══════════════════════════════════════════════════════════════════ */

import {
  ChallengeProjectSnapshot,
  EMPTY_CHALLENGE_PROJECT_SNAPSHOT,
} from '../../data/repositories/challenge-context.repository';
import { ActivityDay, DEFAULT_WRITING_GOALS, WritingGoals } from '../gamification/gamification.models';
import { utcDateKey } from '../gamification/gamification-progress';
import { ChallengeContext } from './challenge.models';

/** Ventana móvil que decide si el manuscrito «sigue vivo». */
const RECENT_WINDOW_DAYS = 7;

export interface ChallengeGamificationSnapshot {
  readonly currentStreak: number;
  /** Última fecha con actividad. Null en una cuenta que nunca ha escrito. */
  readonly lastActiveDate: string | null;
  readonly goals: WritingGoals;
  readonly activityDays: readonly ActivityDay[];
  readonly todayActiveSeconds: number;
}

export const EMPTY_CHALLENGE_GAMIFICATION_SNAPSHOT: ChallengeGamificationSnapshot = {
  currentStreak: 0,
  lastActiveDate: null,
  goals: DEFAULT_WRITING_GOALS,
  activityDays: [],
  todayActiveSeconds: 0,
};

export interface ComposeChallengeContextInput {
  readonly projectId: string | null;
  readonly projectTitle: string | null;
  readonly project?: ChallengeProjectSnapshot;
  readonly gamification?: ChallengeGamificationSnapshot;
  readonly now?: Date;
}

export function composeChallengeContext(input: ComposeChallengeContextInput): ChallengeContext {
  const project = input.project ?? EMPTY_CHALLENGE_PROJECT_SNAPSHOT;
  const gamification = input.gamification ?? EMPTY_CHALLENGE_GAMIFICATION_SNAPSHOT;
  const now = input.now ?? new Date();

  // Todo el canal de progresión indexa los días en UTC. Derivar «hoy» en hora
  // local rompería la correspondencia justo en las últimas horas del día:
  // quien escribiera a las 22:00 en UTC-3 vería «0 palabras hoy» con 500
  // recién escritas. Se usa la misma clave que produce el resto del sistema.
  const today = utcDateKey(now);

  const byDate = new Map(gamification.activityDays.map(day => [day.date, day] as const));
  const recentKeys = lastDateKeys(now, RECENT_WINDOW_DAYS);

  const wordsWrittenLast7Days = recentKeys.reduce(
    (total, key) => total + nonNegative(byDate.get(key)?.wordsWritten ?? 0),
    0,
  );

  return {
    forDate: today,
    projectId: input.projectId,
    projectTitle: input.projectTitle,

    currentStreak: nonNegative(gamification.currentStreak),
    daysSinceLastActivity: daysSinceLastActivity(gamification.lastActiveDate, today),
    weeklyWordsGoal: nonNegative(gamification.goals?.weeklyWords ?? DEFAULT_WRITING_GOALS.weeklyWords),
    dailyMinutesGoal: nonNegative(gamification.goals?.dailyMinutes ?? DEFAULT_WRITING_GOALS.dailyMinutes),

    wordsWrittenToday: nonNegative(byDate.get(today)?.wordsWritten ?? 0),
    activeMinutesToday: Math.floor(nonNegative(gamification.todayActiveSeconds) / 60),
    wordsWrittenLast7Days,

    openDocumentId: project.openDocumentId,
    openDocumentTitle: project.openDocumentTitle,
    openDocumentWordCount: nonNegative(project.openDocumentWordCount),

    chaptersInDraft: nonNegative(project.chaptersInDraft),
    chaptersNeedingWork: nonNegative(project.chaptersNeedingWork),
    openFindings: nonNegative(project.openFindings),

    characterCount: nonNegative(project.characterCount),
    placeCount: nonNegative(project.placeCount),
    relationCount: nonNegative(project.relationCount),
    plotThreadCount: nonNegative(project.plotThreadCount),
    charactersWithoutSummary: nonNegative(project.charactersWithoutSummary),
  };
}

/**
 * Cuántos días lleva el escritor sin aparecer.
 *
 * Sin actividad registrada devuelve 0, no infinito. La regla de recuperación
 * del motor dispara a partir de dos días y dice «vuelve al manuscrito»: a
 * quien acaba de crear la cuenta eso le reprocharía una ausencia que nunca
 * existió. No se puede recuperar una racha que no se ha tenido.
 */
export function daysSinceLastActivity(lastActiveDate: string | null, todayKey: string): number {
  if (!lastActiveDate) return 0;

  const last = toDateKey(lastActiveDate);
  if (!last) return 0;

  const elapsed = dayDifference(last, todayKey);
  // Un reloj adelantado en el cliente no debe producir días negativos.
  return Math.max(0, elapsed);
}

/** Claves UTC de los últimos `count` días, hoy incluido. */
function lastDateKeys(now: Date, count: number): string[] {
  const keys: string[] = [];
  for (let offset = 0; offset < count; offset += 1) {
    const day = new Date(now.getTime());
    day.setUTCDate(day.getUTCDate() - offset);
    keys.push(utcDateKey(day));
  }
  return keys;
}

function toDateKey(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return value;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? utcDateKey(parsed) : null;
}

function dayDifference(fromKey: string, toKey: string): number {
  const from = Date.parse(`${fromKey}T00:00:00Z`);
  const to = Date.parse(`${toKey}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.round((to - from) / 86_400_000);
}

function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}
