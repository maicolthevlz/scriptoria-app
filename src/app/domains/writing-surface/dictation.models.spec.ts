import { describe, expect, it } from 'vitest';

import {
  DictationCandidate,
  findDictatedEntities,
  foldName,
  foldWithIndex,
  segmentDictation,
} from './dictation.models';

/**
 * Dictation is only worth shipping if the references it produces are right.
 * A wrong one is worse than none: it writes a link into the graph that the
 * continuity report and the pulse will then reason over as fact.
 */

const cast: DictationCandidate[] = [
  { entityId: 'e1', name: 'Elena' },
  { entityId: 'e2', name: 'Marcus' },
  // Deliberately the short name first: if the engine stops sorting by length,
  // this order is what lets «Roiz» steal the match from «Comandante Roiz».
  { entityId: 'e3', name: 'Roiz' },
  { entityId: 'e4', name: 'Comandante Roiz' },
  { entityId: 'e5', name: 'Nahia' },
];

const names = (transcript: string) =>
  findDictatedEntities(transcript, cast).map(match => match.name);

describe('hearing the cast', () => {
  it('finds a name in ordinary speech', () => {
    expect(names('elena cruzó el patio hacia la torre')).toEqual(['Elena']);
  });

  it('does not care about case or accents', () => {
    // The same dictation comes back spelled differently across runs.
    for (const said of ['Elena', 'elena', 'ELENA', 'Eléna']) {
      expect(names(`${said} entró`), said).toEqual(['Elena']);
    }
  });

  it('prefers the longer name over the fragment inside it', () => {
    // Hearing the commander must not also produce a stray Roiz.
    expect(names('el comandante roiz ordenó la retirada')).toEqual(['Comandante Roiz']);
  });

  it('still finds the short name when that is what was said', () => {
    expect(names('roiz bajó la mirada')).toEqual(['Roiz']);
  });

  it('keeps every name in the order it was spoken', () => {
    expect(names('marcus miró a elena y luego a nahia'))
      .toEqual(['Marcus', 'Elena', 'Nahia']);
  });

  it('never fires inside a longer word', () => {
    expect(names('elenamar es otro lugar')).toEqual([]);
    expect(names('la marcusiana teoría')).toEqual([]);
  });

  it('never fires on a Spanish possessive', () => {
    // «las cosas de Elena» is the name; «Elenas» is not.
    expect(names('los elenas del pueblo')).toEqual([]);
  });

  it('fires next to punctuation, which is where speech engines put it', () => {
    expect(names('—Elena, espera —dijo Marcus.')).toEqual(['Elena', 'Marcus']);
  });

  it('says nothing about an empty transcript or an empty cast', () => {
    expect(findDictatedEntities('', cast)).toEqual([]);
    expect(findDictatedEntities('   ', cast)).toEqual([]);
    expect(findDictatedEntities('elena entró', [])).toEqual([]);
  });

  it('ignores a one-letter name, which would match everywhere', () => {
    expect(findDictatedEntities('a la orilla', [{ entityId: 'x', name: 'a' }])).toEqual([]);
  });
});

describe('offsets survive the folding', () => {
  it('maps every folded position back to the original string', () => {
    // The map is a guard rail, not a bug fix: with mark-stripping, no Latin
    // character folds to a different length, so today the offsets would line
    // up without it. It exists so that stops being something to rely on —
    // change the fold and the map keeps the slices honest.
    const original = 'Andrés miró a Elena';
    const { folded, map } = foldWithIndex(original);
    expect(folded).toBe('andres miro a elena');
    // Monotone, in bounds, and one past the end at the tail.
    for (let index = 0; index < folded.length; index++) {
      expect(map[index]).toBeLessThan(original.length);
      if (index > 0) expect(map[index]!).toBeGreaterThanOrEqual(map[index - 1]!);
    }
    expect(map[folded.length]).toBe(original.length);

    // Every folded span slices the original back to something that folds to
    // itself — the property the matcher actually depends on.
    for (const [from, to] of [[0, 6], [7, 11], [14, 19]] as const) {
      expect(foldName(original.slice(map[from]!, map[to]!))).toBe(folded.slice(from, to));
    }
  });

  it('slices the transcript, not the folded copy', () => {
    const transcript = 'Andrés miró a Eléna con cansancio';
    const [match] = findDictatedEntities(transcript, cast);
    expect(match).toBeDefined();
    expect(transcript.slice(match!.start, match!.end)).toBe('Eléna');
    expect(match!.matched).toBe('Eléna');
    // The reference itself carries the catalogue spelling, not what was heard.
    expect(match!.name).toBe('Elena');
  });

  it('folds a name whose accent decomposes', () => {
    expect(foldName('Comandante Roíz')).toBe('comandante roiz');
  });
});

describe('splitting a transcript for the editor', () => {
  it('alternates prose and references', () => {
    expect(segmentDictation('elena miró a marcus', cast)).toEqual([
      { text: 'Elena', entityId: 'e1' },
      { text: ' miró a ' },
      { text: 'Marcus', entityId: 'e2' },
    ]);
  });

  it('keeps the tail after the last name', () => {
    expect(segmentDictation('habló elena y se marchó', cast)).toEqual([
      { text: 'habló ' },
      { text: 'Elena', entityId: 'e1' },
      { text: ' y se marchó' },
    ]);
  });

  it('returns the sentence untouched when nobody is named', () => {
    expect(segmentDictation('el aire olía a hierro', cast))
      .toEqual([{ text: 'el aire olía a hierro' }]);
  });

  it('returns nothing at all for an empty transcript', () => {
    expect(segmentDictation('', cast)).toEqual([]);
  });

  it('rebuilds the sentence with the catalogue spelling', () => {
    const segments = segmentDictation('eléna y el comandante roiz callaron', cast);
    expect(segments.map(segment => segment.text).join(''))
      .toBe('Elena y el Comandante Roiz callaron');
  });
});
