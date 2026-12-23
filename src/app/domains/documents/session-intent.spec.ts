import { describe, expect, it } from 'vitest';

import { WritingSession } from './writing.models';
import {
  groupSessionsByDay,
  intentOf,
  modeForIntent,
  normalizeIntent,
  summarizeSession,
  totalsByIntent,
} from './session-intent.models';

function session(overrides: Partial<WritingSession> = {}): WritingSession {
  return {
    id: 's1',
    userId: 'u1',
    projectId: 'p1',
    documentId: 'd1',
    mode: 'FIRST_DRAFT',
    goalWords: null,
    startWordCount: 0,
    currentWordCount: 0,
    wordsWritten: 0,
    activeSeconds: 0,
    status: 'COMPLETED',
    startedAt: new Date('2026-08-09T10:00:00'),
    lastActivityAt: new Date('2026-08-09T10:30:00'),
    endedAt: new Date('2026-08-09T10:30:00'),
    createdAt: new Date('2026-08-09T10:00:00'),
    updatedAt: new Date('2026-08-09T10:30:00'),
    ...overrides,
  };
}

describe('session intent ↔ mode compatibility', () => {
  it('maps only revision onto the REVISION mode', () => {
    expect(modeForIntent('REVISE')).toBe('REVISION');
    expect(modeForIntent('WRITE')).toBe('FIRST_DRAFT');
    // Planning and worldbuilding must not reclassify a writer's drafting
    // streak, so they stay FIRST_DRAFT.
    expect(modeForIntent('PLAN')).toBe('FIRST_DRAFT');
    expect(modeForIntent('WORLDBUILD')).toBe('FIRST_DRAFT');
  });

  it('infers an intent for sessions written before intents existed', () => {
    expect(normalizeIntent(undefined, 'REVISION')).toBe('REVISE');
    expect(normalizeIntent(undefined, 'FIRST_DRAFT')).toBe('WRITE');
    expect(normalizeIntent(null)).toBe('WRITE');
  });

  it('rejects an unknown stored intent instead of trusting it', () => {
    expect(normalizeIntent('PROCRASTINATE', 'REVISION')).toBe('REVISE');
  });

  it('reads the stored intent when present', () => {
    expect(intentOf({ mode: 'FIRST_DRAFT', metadata: { intent: 'WORLDBUILD' } })).toBe('WORLDBUILD');
  });

  it('falls back to the mode when metadata is absent', () => {
    expect(intentOf({ mode: 'REVISION' })).toBe('REVISE');
  });
});

describe('session summary', () => {
  it('reports minutes, words and the chapter', () => {
    const summary = summarizeSession(
      session({ activeSeconds: 2_820, wordsWritten: 1_284 }),
      'Capítulo 9',
      'WRITE',
    );

    expect(summary.minutes).toBe(47);
    expect(summary.words).toBe(1_284);
    expect(summary.documentTitle).toBe('Capítulo 9');
  });

  it('marks a declared goal met or missed', () => {
    expect(summarizeSession(session({ wordsWritten: 1_284, goalWords: 1_000 }), 'x', 'WRITE').goalMet).toBe(true);
    expect(summarizeSession(session({ wordsWritten: 400, goalWords: 1_000 }), 'x', 'WRITE').goalMet).toBe(false);
  });

  it('never calls a goal-less session a failure', () => {
    const summary = summarizeSession(session({ wordsWritten: 12, goalWords: null }), 'x', 'PLAN');

    expect(summary.goalWords).toBeNull();
    expect(summary.goalMet).toBe(true);
  });

  it('does not report negative words from a shrinking draft', () => {
    expect(summarizeSession(session({ wordsWritten: -50 }), 'x', 'REVISE').words).toBe(0);
  });
});

describe('session history', () => {
  it('totals sessions per local day, newest first', () => {
    const days = groupSessionsByDay([
      session({ startedAt: new Date('2026-08-09T10:00:00'), activeSeconds: 1_800, wordsWritten: 500 }),
      session({ startedAt: new Date('2026-08-09T20:00:00'), activeSeconds: 600, wordsWritten: 120 }),
      session({ startedAt: new Date('2026-08-07T09:00:00'), activeSeconds: 900, wordsWritten: 300 }),
    ]);

    expect(days.map(day => day.date)).toEqual(['2026-08-09', '2026-08-07']);
    expect(days[0]).toMatchObject({ minutes: 40, words: 620, sessions: 2 });
  });

  it('returns nothing for an empty history rather than a zero row', () => {
    expect(groupSessionsByDay([])).toEqual([]);
  });

  it('splits creative time by what the writer was doing', () => {
    const totals = totalsByIntent([
      { intent: 'WRITE', activeSeconds: 3_600 },
      { intent: 'WORLDBUILD', activeSeconds: 1_800 },
      { intent: 'WRITE', activeSeconds: 600 },
    ]);

    expect(totals.WRITE).toBe(70);
    expect(totals.WORLDBUILD).toBe(30);
    expect(totals.PLAN).toBe(0);
  });
});
