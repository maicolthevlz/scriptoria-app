import { describe, expect, it } from 'vitest';

import {
  BETA_REACTIONS,
  newShareToken,
  readerKey,
  retentionCurve,
  steepestDrop,
} from './beta-reader.models';

describe('the share token', () => {
  it('matches the shape the column will accept', () => {
    // The check constraint is `[A-Za-z0-9_-]{24,64}`. A token that fails it
    // would only be discovered when a writer tried to share.
    for (let attempt = 0; attempt < 40; attempt++) {
      const token = newShareToken();
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/u);
      expect(token.length).toBeGreaterThanOrEqual(24);
      expect(token.length).toBeLessThanOrEqual(64);
    }
  });

  it('does not repeat', () => {
    const seen = new Set(Array.from({ length: 200 }, () => newShareToken()));
    expect(seen.size).toBe(200);
  });
});

describe('the reader key', () => {
  const fakeStorage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, value); },
    };
  };

  it('is stable for the same browser', () => {
    const storage = fakeStorage();
    expect(readerKey(storage)).toBe(readerKey(storage));
  });

  it('replaces one that is too short for the server to accept', () => {
    // The RPC rejects anything under 8 characters, so a stale or truncated
    // value must be reissued rather than sent and silently dropped.
    const storage = fakeStorage();
    storage.setItem('scriptoria.beta-reader.v1', 'abc');
    expect(readerKey(storage).length).toBeGreaterThanOrEqual(8);
  });
});

describe('where readers stopped', () => {
  it('reads as survival, not as a histogram', () => {
    // Three readers stopped at 0, 2 and 4 of five paragraphs. A histogram
    // would show one reader at the end and suggest most finished; the curve
    // shows the two thirds who did not.
    const curve = retentionCurve(
      [{ paragraph: 0, readers: 1 }, { paragraph: 2, readers: 1 }, { paragraph: 4, readers: 1 }],
      5,
    );
    expect(curve.map(point => point.readers)).toEqual([3, 2, 2, 1, 1]);
    expect(curve[0].share).toBe(1);
    expect(curve[4].share).toBeCloseTo(1 / 3);
  });

  it('never rises as the chapter goes on', () => {
    const curve = retentionCurve(
      [{ paragraph: 1, readers: 4 }, { paragraph: 3, readers: 2 }, { paragraph: 6, readers: 1 }],
      7,
    );
    for (let index = 1; index < curve.length; index++) {
      expect(curve[index].share).toBeLessThanOrEqual(curve[index - 1].share);
    }
  });

  it('says nothing when nobody has read it', () => {
    expect(retentionCurve([], 5)).toEqual([]);
    expect(retentionCurve([{ paragraph: 0, readers: 0 }], 5)).toEqual([]);
    expect(retentionCurve([{ paragraph: 0, readers: 3 }], 0)).toEqual([]);
  });

  it('finds the paragraph that loses the most readers', () => {
    const curve = retentionCurve(
      [{ paragraph: 1, readers: 6 }, { paragraph: 5, readers: 2 }],
      6,
    );
    // Six of eight stop right after the second paragraph.
    expect(steepestDrop(curve)).toMatchObject({ paragraph: 2 });
  });

  it('returns nothing when nobody dropped', () => {
    const curve = retentionCurve([{ paragraph: 4, readers: 5 }], 5);
    expect(steepestDrop(curve)).toBeNull();
  });
});

describe('the reactions offered', () => {
  it('keeps the set small enough that a reader answers', () => {
    expect(BETA_REACTIONS).toHaveLength(4);
  });

  it('offers something the writer can act on, not a score', () => {
    // No stars, no thumbs: every option names a reading experience.
    const kinds = BETA_REACTIONS.map(reaction => reaction.kind);
    expect(kinds).toEqual(['LOVE', 'MOVED', 'CONFUSED', 'BORED']);
    expect(kinds).not.toContain('LIKE');
    expect(kinds).not.toContain('DISLIKE');
  });
});
