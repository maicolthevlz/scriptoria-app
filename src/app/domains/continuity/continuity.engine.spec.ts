import { describe, expect, it } from 'vitest';

import { analyzeContinuity } from './continuity.engine';
import {
  ContinuityContext,
  ContinuityEntity,
  ContinuityEvent,
  ContinuityMention,
  ContinuityThread,
  DEFAULT_CONTINUITY_OPTIONS,
  normalizeRole,
} from './continuity.models';

/**
 * The engine's whole value rests on being believed. Every test here is either
 * "this is the mistake it must catch" or — just as important — "this is the
 * legitimate choice it must stay quiet about", because a checker that fires on
 * ordinary craft gets switched off and then catches nothing at all.
 */

const chapters = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `c${index + 1}`,
    title: `Capítulo ${index + 1}`,
    order: index + 1,
    wordCount: 1200,
  }));

const character = (id: string, name: string): ContinuityEntity =>
  ({ id, name, typeKey: 'CHARACTER', enumeratedFields: [] });

const prop = (id: string, name: string): ContinuityEntity =>
  ({ id, name, typeKey: 'OBJECT', enumeratedFields: [] });

const seenIn = (entityId: string, ...documentIds: string[]): ContinuityMention[] =>
  documentIds.map(documentId => ({ documentId, entityId }));

function context(patch: Partial<ContinuityContext> = {}): ContinuityContext {
  return {
    documents: chapters(10),
    entities: [],
    mentions: [],
    events: [],
    threads: [],
    ...patch,
  };
}

const kinds = (findings: { kind: string }[]) => findings.map(finding => finding.kind);

describe('appearing after being written out', () => {
  const elena = character('e1', 'Elena');
  const death: ContinuityEvent = {
    id: 'ev1',
    title: 'La caída de Elena',
    sortValue: 90,
    documentId: 'c4',
    roles: { e1: 'MUERE' },
  };

  it('catches the appearance after the exit', () => {
    const findings = analyzeContinuity(context({
      entities: [elena],
      events: [death],
      mentions: seenIn('e1', 'c2', 'c3', 'c4', 'c7'),
    }));

    const afterExit = findings.filter(finding => finding.kind === 'APPEARANCE_AFTER_EXIT');
    expect(afterExit).toHaveLength(1);
    expect(afterExit[0].severity).toBe('ALERT');
    expect(afterExit[0].documentId).toBe('c7');
    expect(afterExit[0].title).toContain('Elena');
  });

  it('says nothing about the chapter where it happens', () => {
    // Dying in chapter 4 requires being in chapter 4.
    const findings = analyzeContinuity(context({
      entities: [elena],
      events: [death],
      mentions: seenIn('e1', 'c2', 'c3', 'c4'),
    }));
    expect(kinds(findings)).not.toContain('APPEARANCE_AFTER_EXIT');
  });

  it('reads the role however it was written', () => {
    for (const role of ['muere', 'MUERE', ' Fallece ', 'Asesinada', 'dies']) {
      const findings = analyzeContinuity(context({
        entities: [elena],
        events: [{ ...death, roles: { e1: role } }],
        mentions: seenIn('e1', 'c7'),
      }));
      expect(kinds(findings), role).toContain('APPEARANCE_AFTER_EXIT');
    }
  });

  it('stays quiet on a role that is not an exit', () => {
    const findings = analyzeContinuity(context({
      entities: [elena],
      events: [{ ...death, title: 'Elena discute con su padre', roles: { e1: 'PARTICIPA' } }],
      mentions: seenIn('e1', 'c7'),
    }));
    expect(kinds(findings)).not.toContain('APPEARANCE_AFTER_EXIT');
  });

  it('refuses to place an event the writer never anchored', () => {
    // Without a chapter there is no position, and guessing one would invent
    // the finding rather than discover it.
    const findings = analyzeContinuity(context({
      entities: [elena],
      events: [{ ...death, documentId: null }],
      mentions: seenIn('e1', 'c7'),
    }));
    expect(kinds(findings)).not.toContain('APPEARANCE_AFTER_EXIT');
  });
});

describe('things that go quiet', () => {
  it('reports an entity the manuscript never mentions', () => {
    const findings = analyzeContinuity(context({ entities: [character('e1', 'Marcus')] }));
    expect(kinds(findings)).toContain('NEVER_MENTIONED');
    expect(findings[0].severity).toBe('NOTICE');
  });

  it('reports an object introduced once and dropped', () => {
    const findings = analyzeContinuity(context({
      entities: [prop('o1', 'Puñal de obsidiana')],
      mentions: seenIn('o1', 'c4'),
    }));
    const once = findings.filter(finding => finding.kind === 'MENTIONED_ONCE');
    expect(once).toHaveLength(1);
    expect(once[0].documentId).toBe('c4');
  });

  it('does not apply the unfired gun to people', () => {
    // A character can walk on once. An object introduced with weight usually
    // cannot, which is the whole distinction.
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'El posadero')],
      mentions: seenIn('e1', 'c4'),
    }));
    expect(kinds(findings)).not.toContain('MENTIONED_ONCE');
  });

  it('counts chapters, not mentions', () => {
    // Four references inside one chapter is still one appearance.
    const findings = analyzeContinuity(context({
      entities: [prop('o1', 'Puñal')],
      mentions: [...seenIn('o1', 'c4'), ...seenIn('o1', 'c4'), ...seenIn('o1', 'c4')],
    }));
    expect(kinds(findings)).toContain('MENTIONED_ONCE');
  });
});

describe('threads left to go cold', () => {
  const thread: ContinuityThread = { id: 't1', name: 'La traición de Aldo', entityIds: ['e1'] };

  it('reports a thread nobody has touched for several chapters', () => {
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'Aldo')],
      threads: [thread],
      mentions: seenIn('e1', 'c1', 'c2', 'c3'),
    }));
    const dormant = findings.filter(finding => finding.kind === 'DORMANT_THREAD');
    expect(dormant).toHaveLength(1);
    expect(dormant[0].threadId).toBe('t1');
    expect(dormant[0].title).toContain('7 capítulos');
  });

  it('stays quiet while the thread is still in play', () => {
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'Aldo')],
      threads: [thread],
      mentions: seenIn('e1', 'c1', 'c8'),
    }));
    expect(kinds(findings)).not.toContain('DORMANT_THREAD');
  });

  it('treats a thread that never surfaced as a plan, not a lapse', () => {
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'Aldo')],
      threads: [thread],
    }));
    expect(kinds(findings)).not.toContain('DORMANT_THREAD');
    // Its member is still reported, once, by the rule that owns that.
    expect(kinds(findings)).toContain('NEVER_MENTIONED');
  });
});

describe('regulars who disappear', () => {
  it('reports someone established who then vanishes', () => {
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'Marcus')],
      mentions: seenIn('e1', 'c1', 'c2', 'c3'),
    }));
    const absent = findings.filter(finding => finding.kind === 'LONG_ABSENCE');
    expect(absent).toHaveLength(1);
    expect(absent[0].title).toContain('Marcus');
  });

  it('never treats a walk-on as a regular', () => {
    // Two appearances is not a pattern, and flagging it is the noise that
    // gets the feature turned off.
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'El mensajero')],
      mentions: seenIn('e1', 'c1', 'c2'),
    }));
    expect(kinds(findings)).not.toContain('LONG_ABSENCE');
  });

  it('stays quiet when they are still around near the end', () => {
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'Marcus')],
      mentions: seenIn('e1', 'c1', 'c5', 'c9'),
    }));
    expect(kinds(findings)).not.toContain('LONG_ABSENCE');
  });
});

describe('the sheet against the prose', () => {
  const elena: ContinuityEntity = {
    id: 'e1',
    name: 'Elena',
    typeKey: 'CHARACTER',
    enumeratedFields: [{
      fieldKey: 'ojos',
      label: 'Ojos',
      value: 'verdes',
      vocabulary: ['verdes', 'azules', 'marrones', 'grises'],
    }],
  };

  it('catches the contradiction', () => {
    const findings = analyzeContinuity(context({
      entities: [elena],
      mentions: [{ documentId: 'c7', entityId: 'e1', excerpts: ['Sus ojos azules lo miraron sin piedad.'] }],
    }));
    const contradiction = findings.filter(finding => finding.kind === 'FIELD_CONTRADICTION');
    expect(contradiction).toHaveLength(1);
    expect(contradiction[0].severity).toBe('ALERT');
    expect(contradiction[0].detail).toContain('verdes');
    expect(contradiction[0].detail).toContain('azules');
  });

  it('agrees with the prose when the prose agrees', () => {
    const findings = analyzeContinuity(context({
      entities: [elena],
      mentions: [{ documentId: 'c7', entityId: 'e1', excerpts: ['Sus ojos verdes brillaban.'] }],
    }));
    expect(kinds(findings)).not.toContain('FIELD_CONTRADICTION');
  });

  it('requires the field to be named, so the curtains are not her eyes', () => {
    // The excerpt has to carry the exact vocabulary word — «azules», not
    // «azul» — or this passes because the word did not match rather than
    // because the label was missing, and the label rule goes untested.
    const findings = analyzeContinuity(context({
      entities: [elena],
      mentions: [{ documentId: 'c7', entityId: 'e1', excerpts: ['Las cortinas azules se movían con el viento.'] }],
    }));
    expect(kinds(findings)).not.toContain('FIELD_CONTRADICTION');
  });

  it('only matches the vocabulary as written, and says so', () => {
    // «un azul intenso» never fires: the field says «azules» and the engine
    // will not conjugate. A miss, deliberately, rather than a false alarm.
    const findings = analyzeContinuity(context({
      entities: [elena],
      mentions: [{ documentId: 'c7', entityId: 'e1', excerpts: ['Sus ojos, de un azul intenso, lo miraron.'] }],
    }));
    expect(kinds(findings)).not.toContain('FIELD_CONTRADICTION');
  });

  it('matches whole words, so «rojizo» is not «rojo»', () => {
    const withRed: ContinuityEntity = {
      ...elena,
      enumeratedFields: [{ fieldKey: 'pelo', label: 'Pelo', value: 'negro', vocabulary: ['negro', 'rojo'] }],
    };
    const findings = analyzeContinuity(context({
      entities: [withRed],
      mentions: [{ documentId: 'c7', entityId: 'e1', excerpts: ['Su pelo rojizo, casi negro, caía suelto.'] }],
    }));
    expect(kinds(findings)).not.toContain('FIELD_CONTRADICTION');
  });

  it('goes quiet without excerpts instead of guessing', () => {
    const findings = analyzeContinuity(context({
      entities: [elena],
      mentions: seenIn('e1', 'c7'),
    }));
    expect(kinds(findings)).not.toContain('FIELD_CONTRADICTION');
  });

  it('will not check a field that does not enumerate its values', () => {
    // With free text there is no vocabulary, only a guess.
    const freeText: ContinuityEntity = {
      ...elena,
      enumeratedFields: [{ fieldKey: 'ojos', label: 'Ojos', value: 'verdes', vocabulary: ['verdes'] }],
    };
    const findings = analyzeContinuity(context({
      entities: [freeText],
      mentions: [{ documentId: 'c7', entityId: 'e1', excerpts: ['Sus ojos azules lo miraron.'] }],
    }));
    expect(kinds(findings)).not.toContain('FIELD_CONTRADICTION');
  });
});

describe('the engine as a whole', () => {
  it('says nothing about an empty manuscript', () => {
    // Every gap rule would read the emptiness as an absence.
    expect(analyzeContinuity(context({ documents: [], entities: [character('e1', 'Elena')] }))).toEqual([]);
  });

  it('puts what is probably wrong above what is worth a look', () => {
    const findings = analyzeContinuity(context({
      entities: [character('e1', 'Elena'), character('e2', 'Marcus')],
      events: [{ id: 'ev1', title: 'La caída', sortValue: 1, documentId: 'c2', roles: { e1: 'muere' } }],
      mentions: [...seenIn('e1', 'c1', 'c2', 'c6')],
    }));
    expect(findings[0].severity).toBe('ALERT');
    expect(findings.at(-1)!.severity).toBe('NOTICE');
  });

  it('reads document order from the field, not the array', () => {
    const shuffled = [...chapters(10)].reverse();
    const findings = analyzeContinuity(context({
      documents: shuffled,
      entities: [character('e1', 'Elena')],
      events: [{ id: 'ev1', title: 'La caída', sortValue: 1, documentId: 'c4', roles: { e1: 'muere' } }],
      mentions: seenIn('e1', 'c7'),
    }));
    expect(kinds(findings)).toContain('APPEARANCE_AFTER_EXIT');
  });

  it('gives every finding a stable id', () => {
    const built = () => analyzeContinuity(context({
      entities: [character('e1', 'Elena'), prop('o1', 'Puñal')],
      mentions: seenIn('o1', 'c4'),
    }));
    expect(built().map(finding => finding.id)).toEqual(built().map(finding => finding.id));
    expect(new Set(built().map(finding => finding.id)).size).toBe(built().length);
  });
});

describe('role normalisation', () => {
  it('strips case, accents and padding', () => {
    expect(normalizeRole('  MUERE ')).toBe('muere');
    expect(normalizeRole('Fallecé')).toBe('fallece');
    expect(normalizeRole('ASESINADA')).toBe('asesinada');
  });

  it('keeps the default exit roles reachable after normalisation', () => {
    // A default that normalises to something else would never match, and
    // every test above would pass while the rule stayed dead in production.
    for (const role of DEFAULT_CONTINUITY_OPTIONS.exitRoles) {
      expect(normalizeRole(role)).toBe(role);
    }
  });
});
