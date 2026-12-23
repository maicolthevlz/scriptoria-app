import {
  ActivityDay,
  DEFAULT_WRITING_GOALS,
  GamificationProgression,
  PersonalRecords,
  RewardLibrary,
  WeeklyProgress,
  WritingGoals,
  XpHistoryEntry,
} from './gamification.models';

export interface ActivitySnapshot {
  date: string;
  activityCount: number;
  /** El día lo cubrió un escudo de racha en vez de escribirse. */
  shielded?: boolean;
}

export interface WritingSessionSnapshot {
  id: string;
  status: 'ACTIVE' | 'COMPLETED' | 'ABANDONED';
  wordsWritten: number;
  activeSeconds: number;
  startedAt: string;
  endedAt: string | null;
}

export interface RevisionSnapshot {
  id: string;
  status: 'OPEN' | 'RESOLVED';
  resolvedAt: string | null;
}

export interface ProgressionSource {
  activity: readonly ActivitySnapshot[];
  sessions: readonly WritingSessionSnapshot[];
  revisions: readonly RevisionSnapshot[];
  goals?: WritingGoals | null;
  completedChapters: number;
  bestDailyStreak: number;
  xpHistory: readonly XpHistoryEntry[];
  rewards: RewardLibrary;
  now?: Date;
}

export function buildGamificationProgression(source: ProgressionSource): GamificationProgression {
  const goals = normalizeWritingGoals(source.goals);
  const now = source.now ?? new Date();
  const today = utcDateKey(now);
  const weekStart = startOfUtcWeek(now);
  const weekEnd = addUtcDays(weekStart, 6);
  const weekStartKey = utcDateKey(weekStart);
  const weekEndKey = utcDateKey(weekEnd);
  const days = new Map<string, ActivityDay>();

  for (const activity of source.activity) {
    if (!isDateKey(activity.date)) continue;
    const day = ensureDay(days, activity.date);
    day.activityCount += nonNegativeInteger(activity.activityCount);
    if (activity.shielded) day.shielded = true;
  }

  const completedSessions = source.sessions.filter(session =>
    session.status === 'COMPLETED'
    && Boolean(session.endedAt)
    && (session.wordsWritten >= 100 || session.activeSeconds >= 300),
  );
  for (const session of completedSessions) {
    const date = utcDateKey(new Date(session.endedAt as string));
    const day = ensureDay(days, date);
    day.wordsWritten += nonNegativeInteger(session.wordsWritten);
    day.activeSeconds += nonNegativeInteger(session.activeSeconds);
    day.sessionsCompleted += 1;
  }

  const resolvedRevisions = source.revisions.filter(revision => revision.status === 'RESOLVED' && Boolean(revision.resolvedAt));
  for (const revision of resolvedRevisions) {
    const date = utcDateKey(new Date(revision.resolvedAt as string));
    ensureDay(days, date).revisionsResolved += 1;
  }

  const weekDays = [...days.values()].filter(day => day.date >= weekStartKey && day.date <= weekEndKey);
  const wordsWritten = sum(weekDays, day => day.wordsWritten);
  const activeSeconds = sum(weekDays, day => day.activeSeconds);
  const sessionsCompleted = sum(weekDays, day => day.sessionsCompleted);
  const revisionsResolved = sum(weekDays, day => day.revisionsResolved);
  // Un día cubierto por un escudo mantiene la racha pero **no** cuenta como
  // día activo de la semana: la meta semanal mide lo que se escribió, y
  // dejarlo sumar convertiría el seguro en una forma de cumplir metas sin
  // escribir.
  const activeDays = weekDays.filter(day =>
    !day.shielded && (day.activityCount > 0 || day.sessionsCompleted > 0 || day.revisionsResolved > 0),
  ).length;
  const todayActiveSeconds = days.get(today)?.activeSeconds ?? 0;

  const weekly: WeeklyProgress = {
    periodStart: weekStartKey,
    periodEnd: weekEndKey,
    wordsWritten,
    activeSeconds,
    sessionsCompleted,
    activeDays,
    revisionsResolved,
    todayActiveSeconds,
    wordsGoalPercent: percent(wordsWritten, goals.weeklyWords),
    sessionsGoalPercent: percent(sessionsCompleted, goals.weeklySessions),
    revisionsGoalPercent: percent(revisionsResolved, goals.weeklyRevisions),
    dailyMinutesGoalPercent: percent(Math.floor(todayActiveSeconds / 60), goals.dailyMinutes),
  };

  const writingDays = [...days.values()].sort(
    (left, right) => right.wordsWritten - left.wordsWritten || right.date.localeCompare(left.date),
  );
  const records: PersonalRecords = {
    favoriteHour: favoriteWritingHour(completedSessions),
    bestWritingDay: writingDays[0]?.wordsWritten ? writingDays[0].date : null,
    bestDayWords: writingDays[0]?.wordsWritten ?? 0,
    longestSessionSeconds: max(completedSessions, session => nonNegativeInteger(session.activeSeconds)),
    mostWordsInSession: max(completedSessions, session => nonNegativeInteger(session.wordsWritten)),
    bestDailyStreak: nonNegativeInteger(source.bestDailyStreak),
    completedChapters: nonNegativeInteger(source.completedChapters),
    resolvedRevisions: resolvedRevisions.length,
  };

  return {
    activityDays: [...days.values()].sort((left, right) => left.date.localeCompare(right.date)),
    weekly,
    records,
    goals,
    xpHistory: [...source.xpHistory],
    rewards: source.rewards,
  };
}

/** Deterministic UTC histogram; ambiguous/invalid dates never become evidence. */
export function favoriteWritingHour(sessions:readonly WritingSessionSnapshot[]):{hour:number|null;sessions:number;atHour:number}{
  const counts=Array<number>(24).fill(0);
  let count=0;
  for(const session of sessions){
    if(session.status!=='COMPLETED'||!session.endedAt||(session.wordsWritten<100&&session.activeSeconds<300))continue;
    if(!/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/u.test(session.startedAt))continue;
    const time=Date.parse(session.startedAt),end=Date.parse(session.endedAt);if(!Number.isFinite(time)||!Number.isFinite(end)||end<time)continue;
    counts[new Date(time).getUTCHours()]++;count++;
  }
  const best=Math.max(...counts),winners=counts.flatMap((value,hour)=>value===best?[hour]:[]);
  return {hour:count>=3&&winners.length===1?winners[0]:null,sessions:count,atHour:best};
}

export function normalizeWritingGoals(value: WritingGoals | null | undefined): WritingGoals {
  return {
    weeklyWords: boundedGoal(value?.weeklyWords, DEFAULT_WRITING_GOALS.weeklyWords, 100, 1_000_000),
    weeklySessions: boundedGoal(value?.weeklySessions, DEFAULT_WRITING_GOALS.weeklySessions, 1, 100),
    dailyMinutes: boundedGoal(value?.dailyMinutes, DEFAULT_WRITING_GOALS.dailyMinutes, 5, 720),
    weeklyRevisions: boundedGoal(value?.weeklyRevisions, DEFAULT_WRITING_GOALS.weeklyRevisions, 1, 500),
  };
}

export function utcDateKey(date: Date): string {
  if (!Number.isFinite(date.getTime())) return '1970-01-01';
  return date.toISOString().slice(0, 10);
}

function startOfUtcWeek(date: Date): Date {
  const result = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = result.getUTCDay();
  result.setUTCDate(result.getUTCDate() - (day === 0 ? 6 : day - 1));
  return result;
}

function addUtcDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function ensureDay(days: Map<string, ActivityDay>, date: string): ActivityDay {
  const existing = days.get(date);
  if (existing) return existing;
  const day: ActivityDay = {
    date,
    activityCount: 0,
    wordsWritten: 0,
    activeSeconds: 0,
    sessionsCompleted: 0,
    revisionsResolved: 0,
    shielded: false,
  };
  days.set(date, day);
  return day;
}

function boundedGoal(value: number | undefined, fallback: number, minimum: number, maximum: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.round(value as number)));
}

function nonNegativeInteger(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function percent(value: number, target: number): number {
  return target > 0 ? Math.min(100, Math.floor((Math.max(0, value) / target) * 100)) : 100;
}

function sum<T>(values: readonly T[], selector: (value: T) => number): number {
  return values.reduce((total, value) => total + selector(value), 0);
}

function max<T>(values: readonly T[], selector: (value: T) => number): number {
  return values.reduce((highest, value) => Math.max(highest, selector(value)), 0);
}

function isDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(value);
}
