import { describe, expect, it } from 'vitest';
import { generateDailyChallenges } from './challenge-engine';
import { ChallengeContext, challengeProgressPercent } from './challenge.models';

const BASE: ChallengeContext = {
  forDate: '2026-07-31',
  projectId: 'p1',
  projectTitle: 'La Corona de Ceniza',
  currentStreak: 5,
  daysSinceLastActivity: 0,
  weeklyWordsGoal: 3500,
  dailyMinutesGoal: 20,
  wordsWrittenToday: 0,
  activeMinutesToday: 0,
  wordsWrittenLast7Days: 2000,
  openDocumentId: null,
  openDocumentTitle: null,
  openDocumentWordCount: 0,
  chaptersInDraft: 0,
  chaptersNeedingWork: 0,
  openFindings: 0,
  characterCount: 3,
  placeCount: 2,
  relationCount: 2,
  plotThreadCount: 1,
  charactersWithoutSummary: 0,
};

const ctx = (patch: Partial<ChallengeContext> = {}): ChallengeContext => ({ ...BASE, ...patch });
const kinds = (context: ChallengeContext) => generateDailyChallenges(context).map(c => c.kind);

describe('generateDailyChallenges', () => {
  it('always returns something, even for an empty account', () => {
    const empty = generateDailyChallenges(ctx({
      weeklyWordsGoal: 0, dailyMinutesGoal: 0, wordsWrittenLast7Days: 0,
      characterCount: 0, placeCount: 0, relationCount: 0, plotThreadCount: 0,
    }));
    expect(empty.length).toBeGreaterThan(0);
    expect(empty[0].target).toBeGreaterThan(0);
  });

  it('puts recovery first after a gap, and keeps it small', () => {
    const result = generateDailyChallenges(ctx({ daysSinceLastActivity: 4 }));
    expect(result[0].kind).toBe('RECOVER_STREAK');
    // A demanding target after a gap is what keeps people away another day.
    expect(result[0].target).toBeLessThanOrEqual(200);
    expect(result[0].difficulty).toBe('LIGERO');
  });

  it('prefers continuing an open document over a bare word count', () => {
    const result = kinds(ctx({ openDocumentId: 'd1', openDocumentTitle: 'Las puertas' }));
    expect(result.indexOf('CONTINUE_DOCUMENT')).toBeLessThan(result.indexOf('WRITE_WORDS'));
  });

  it('carries the document through so the challenge can open it', () => {
    const [first] = generateDailyChallenges(ctx({ openDocumentId: 'd1', openDocumentTitle: 'X' }));
    expect(first.documentId).toBe('d1');
    expect(first.projectId).toBe('p1');
  });

  it('never offers worldbuilding while the manuscript is starving', () => {
    const starving = kinds(ctx({
      wordsWrittenLast7Days: 0, characterCount: 0, placeCount: 0, relationCount: 0,
    }));
    expect(starving).not.toContain('CREATE_CHARACTER');
    expect(starving).not.toContain('ADD_PLACE');
  });

  it('offers worldbuilding once the manuscript is moving', () => {
    const alive = kinds(ctx({
      wordsWrittenLast7Days: 1200, characterCount: 2, placeCount: 0, relationCount: 0,
    }));
    expect(alive.some(kind => kind === 'ADD_PLACE' || kind === 'CONNECT_CHARACTERS')).toBe(true);
  });

  it('never asks the writer to clear the whole review pile', () => {
    const [review] = generateDailyChallenges(ctx({ openFindings: 40 }))
      .filter(c => c.kind === 'REVIEW_FINDINGS');
    expect(review).toBeDefined();
    expect(review.target).toBeLessThanOrEqual(5);
  });

  it('derives the daily word target from the weekly goal', () => {
    const [write] = generateDailyChallenges(ctx({ weeklyWordsGoal: 7000 }))
      .filter(c => c.kind === 'WRITE_WORDS');
    expect(write.target).toBe(1000);
    expect(write.difficulty).toBe('EXIGENTE');
  });

  it('never produces a zero target, even with goals unset', () => {
    for (const challenge of generateDailyChallenges(ctx({ weeklyWordsGoal: 0, dailyMinutesGoal: 0 }))) {
      expect(challenge.target).toBeGreaterThan(0);
    }
  });

  it('gives one challenge per kind and respects the limit', () => {
    const result = generateDailyChallenges(ctx({
      openDocumentId: 'd1', chaptersInDraft: 3, chaptersNeedingWork: 2, openFindings: 9,
    }));
    expect(result.length).toBeLessThanOrEqual(3);
    expect(new Set(result.map(c => c.kind)).size).toBe(result.length);
  });

  it('is stable across runs so a regeneration cannot duplicate a day', () => {
    const context = ctx({ openDocumentId: 'd1' });
    expect(generateDailyChallenges(context).map(c => c.key))
      .toEqual(generateDailyChallenges(context).map(c => c.key));
    expect(generateDailyChallenges(context)[0].key).toContain('2026-07-31');
  });

  it('marks a challenge complete when today already met it', () => {
    const [write] = generateDailyChallenges(ctx({ weeklyWordsGoal: 1400, wordsWrittenToday: 900 }))
      .filter(c => c.kind === 'WRITE_WORDS');
    expect(write.status).toBe('COMPLETED');
    expect(challengeProgressPercent(write)).toBe(100);
  });

  it('clamps progress percent for a partly done challenge', () => {
    const [write] = generateDailyChallenges(ctx({ weeklyWordsGoal: 1400, wordsWrittenToday: 100 }))
      .filter(c => c.kind === 'WRITE_WORDS');
    expect(write.status).toBe('OPEN');
    expect(challengeProgressPercent(write)).toBe(50);
  });
});
