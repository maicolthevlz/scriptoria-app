import { describe, expect, it } from 'vitest';
import { EMPTY_EQUIPPED_REWARDS } from './gamification.models';
import { buildGamificationProgression, normalizeWritingGoals } from './gamification-progress';

const emptyRewards = {
  definitions: [],
  unlocked: [],
  equipped: { ...EMPTY_EQUIPPED_REWARDS, userId: 'user-1' },
};

describe('buildGamificationProgression', () => {
  it('derives weekly progress, records and calendar from completed server records', () => {
    const result = buildGamificationProgression({
      now: new Date('2026-07-22T18:00:00.000Z'),
      activity: [
        { date: '2026-07-21', activityCount: 3 },
        { date: '2026-07-22', activityCount: 2 },
      ],
      sessions: [
        {
          id: 'session-1',
          status: 'COMPLETED',
          wordsWritten: 850,
          activeSeconds: 1800,
          startedAt: '2026-07-21T10:00:00.000Z',
          endedAt: '2026-07-21T10:30:00.000Z',
        },
        {
          id: 'session-2',
          status: 'COMPLETED',
          wordsWritten: 1200,
          activeSeconds: 2700,
          startedAt: '2026-07-22T10:00:00.000Z',
          endedAt: '2026-07-22T10:45:00.000Z',
        },
        {
          id: 'active-session',
          status: 'ACTIVE',
          wordsWritten: 5000,
          activeSeconds: 5000,
          startedAt: '2026-07-22T14:00:00.000Z',
          endedAt: null,
        },
      ],
      revisions: [
        { id: 'revision-1', status: 'RESOLVED', resolvedAt: '2026-07-22T15:00:00.000Z' },
        { id: 'revision-2', status: 'OPEN', resolvedAt: null },
      ],
      goals: { weeklyWords: 2000, weeklySessions: 2, dailyMinutes: 30, weeklyRevisions: 2 },
      completedChapters: 4,
      bestDailyStreak: 7,
      xpHistory: [],
      rewards: emptyRewards,
    });

    expect(result.weekly).toMatchObject({
      periodStart: '2026-07-20',
      periodEnd: '2026-07-26',
      wordsWritten: 2050,
      sessionsCompleted: 2,
      activeSeconds: 4500,
      revisionsResolved: 1,
      activeDays: 2,
      wordsGoalPercent: 100,
      sessionsGoalPercent: 100,
      revisionsGoalPercent: 50,
      dailyMinutesGoalPercent: 100,
    });
    expect(result.records).toEqual({
      favoriteHour: {hour:null,sessions:2,atHour:2},
      bestWritingDay: '2026-07-22',
      bestDayWords: 1200,
      longestSessionSeconds: 2700,
      mostWordsInSession: 1200,
      bestDailyStreak: 7,
      completedChapters: 4,
      resolvedRevisions: 1,
    });
    expect(result.activityDays.find(day => day.date === '2026-07-22')).toMatchObject({
      activityCount: 2,
      wordsWritten: 1200,
      sessionsCompleted: 1,
      revisionsResolved: 1,
    });
  });

  it('does not count active, abandoned or trivial sessions as completed work', () => {
    const result = buildGamificationProgression({
      now: new Date('2026-07-22T18:00:00.000Z'),
      activity: [],
      sessions: [
        {
          id: 'session-1',
          status: 'ABANDONED',
          wordsWritten: 900,
          activeSeconds: 1200,
          startedAt: '2026-07-22T10:00:00.000Z',
          endedAt: '2026-07-22T10:20:00.000Z',
        },
        {
          id: 'session-2',
          status: 'COMPLETED',
          wordsWritten: 10,
          activeSeconds: 30,
          startedAt: '2026-07-22T12:00:00.000Z',
          endedAt: '2026-07-22T12:00:30.000Z',
        },
      ],
      revisions: [],
      completedChapters: 0,
      bestDailyStreak: 0,
      xpHistory: [],
      rewards: emptyRewards,
    });

    expect(result.weekly.wordsWritten).toBe(0);
    expect(result.weekly.sessionsCompleted).toBe(0);
    expect(result.records.bestWritingDay).toBeNull();
  });
});

describe('normalizeWritingGoals', () => {
  it('uses defaults and clamps values to the server limits', () => {
    expect(normalizeWritingGoals(undefined)).toEqual({
      weeklyWords: 3000,
      weeklySessions: 3,
      dailyMinutes: 20,
      weeklyRevisions: 2,
    });
    expect(normalizeWritingGoals({
      weeklyWords: 1,
      weeklySessions: 999,
      dailyMinutes: Number.NaN,
      weeklyRevisions: -1,
    })).toEqual({
      weeklyWords: 100,
      weeklySessions: 100,
      dailyMinutes: 20,
      weeklyRevisions: 1,
    });
  });
});
