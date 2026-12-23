import { describe, expect, it } from 'vitest';

import {
  WritingSession,
  activeTimeLabel,
  shouldCountWritingSecond,
  writingSessionProgress,
} from './writing.models';

function session(changes: Partial<WritingSession> = {}): WritingSession {
  const now = new Date('2026-07-24T12:00:00Z');
  return {
    id: 'session',
    userId: 'user',
    projectId: 'project',
    documentId: 'document',
    mode: 'FIRST_DRAFT',
    goalWords: 500,
    startWordCount: 1000,
    currentWordCount: 1250,
    wordsWritten: 250,
    activeSeconds: 900,
    status: 'ACTIVE',
    startedAt: now,
    lastActivityAt: now,
    endedAt: null,
    createdAt: now,
    updatedAt: now,
    ...changes,
  };
}

describe('writing session presentation', () => {
  it('calculates a bounded word-goal progress', () => {
    expect(writingSessionProgress(session())).toBe(50);
    expect(writingSessionProgress(session({ wordsWritten: 700 }))).toBe(100);
  });

  it('does not invent progress for free sessions', () => {
    expect(writingSessionProgress(session({ goalWords: null }))).toBe(0);
  });

  it('formats active time for short and long sessions', () => {
    expect(activeTimeLabel(65)).toBe('01:05');
    expect(activeTimeLabel(3661)).toBe('1:01:01');
    expect(activeTimeLabel(-4)).toBe('00:00');
  });

  it('counts only visible, focused and recently active writing time', () => {
    const base = {
      hasSession: true,
      windowFocused: true,
      documentHidden: false,
      lastActivityAt: 1000,
      now: 60000,
    };
    expect(shouldCountWritingSecond(base)).toBe(true);
    expect(shouldCountWritingSecond({ ...base, documentHidden: true })).toBe(false);
    expect(shouldCountWritingSecond({ ...base, windowFocused: false })).toBe(false);
    expect(shouldCountWritingSecond({ ...base, now: 62000 })).toBe(false);
  });
});
