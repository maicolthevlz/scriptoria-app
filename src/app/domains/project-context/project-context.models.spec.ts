import { describe, expect, it } from 'vitest';

import {
  ContextualPin,
  EMPTY_PROJECT_DNA,
  MAX_PINS_PER_SCOPE,
  NarrativeBacklink,
  ProjectHealthSignal,
  SceneMemory,
  canPin,
  declaredDnaRules,
  normalizeProjectDna,
  projectDnaIsEmpty,
  sceneMemoryIsWorthShowing,
  sortBacklinks,
  sortHealthSignals,
} from './project-context.models';

describe('normalizeProjectDna', () => {
  it('returns the empty DNA for anything unusable', () => {
    expect(normalizeProjectDna(null)).toEqual(EMPTY_PROJECT_DNA);
    expect(normalizeProjectDna('dark fantasy')).toEqual(EMPTY_PROJECT_DNA);
  });

  it('keeps declared values and rejects unknown enum members', () => {
    const dna = normalizeProjectDna({
      genre: '  Dark Fantasy  ',
      pov: 'THIRD_LIMITED',
      tense: 'FUTURE',
      themes: ['Pérdida', 'Poder', 'Pérdida'],
      dialogueConvention: 'EM_DASH',
    });

    expect(dna.genre).toBe('Dark Fantasy');
    expect(dna.pov).toBe('THIRD_LIMITED');
    expect(dna.tense).toBe('UNSET');
    expect(dna.themes).toEqual(['Pérdida', 'Poder']);
  });

  it('caps list length so an edited archive cannot bloat the project', () => {
    const dna = normalizeProjectDna({ themes: Array.from({ length: 80 }, (_, i) => `tema-${i}`) });
    expect(dna.themes.length).toBeLessThanOrEqual(24);
  });

  it('discards an invalid updatedAt rather than storing garbage', () => {
    expect(normalizeProjectDna({ updatedAt: 'ayer' }).updatedAt).toBeNull();
    expect(normalizeProjectDna({ updatedAt: '2026-08-09T00:00:00.000Z' }).updatedAt)
      .toBe('2026-08-09T00:00:00.000Z');
  });
});

describe('projectDnaIsEmpty', () => {
  it('is true for a project whose author declared nothing', () => {
    expect(projectDnaIsEmpty(EMPTY_PROJECT_DNA)).toBe(true);
  });

  it('is false as soon as one rule exists', () => {
    expect(projectDnaIsEmpty(normalizeProjectDna({ pov: 'FIRST' }))).toBe(false);
  });
});

describe('declaredDnaRules', () => {
  it('emits nothing when nothing was declared', () => {
    expect(declaredDnaRules(EMPTY_PROJECT_DNA)).toEqual([]);
  });

  it('only emits rules the author actually set', () => {
    const rules = declaredDnaRules(normalizeProjectDna({
      pov: 'THIRD_LIMITED',
      styleNotes: ['Sin aperturas expositivas'],
    }));

    expect(rules).toHaveLength(2);
    expect(rules.every(rule => rule.kind === 'DNA_RULE')).toBe(true);
    expect(rules[1].label).toBe('Sin aperturas expositivas');
  });
});

describe('sortBacklinks', () => {
  const link = (
    id: string,
    confidence: NarrativeBacklink['confidence'],
    occurredAt: string | null,
  ): NarrativeBacklink => ({
    target: { kind: 'DOCUMENT', id, label: id, route: null },
    relation: 'APPEARS_IN',
    confidence,
    context: '',
    occurredAt,
  });

  it('puts author-made links above detected ones', () => {
    const sorted = sortBacklinks([
      link('detected', 'DETECTED', '2026-08-01'),
      link('linked', 'LINKED', '2026-01-01'),
    ]);

    expect(sorted.map(item => item.target.id)).toEqual(['linked', 'detected']);
  });

  it('orders equally-confident links by recency', () => {
    const sorted = sortBacklinks([
      link('old', 'LINKED', '2026-01-01'),
      link('new', 'LINKED', '2026-08-01'),
    ]);

    expect(sorted.map(item => item.target.id)).toEqual(['new', 'old']);
  });
});

describe('sceneMemoryIsWorthShowing', () => {
  const now = new Date('2026-08-09T00:00:00.000Z');

  const memory = (overrides: Partial<SceneMemory>): SceneMemory => ({
    document: { kind: 'DOCUMENT', id: 'doc', label: 'Escena', route: null },
    povEntity: null,
    place: null,
    characters: [],
    objective: '',
    previousScene: null,
    previousSceneSummary: '',
    notes: [],
    openRevisionMarks: 0,
    lastEditedAt: '2026-08-08T00:00:00.000Z',
    ...overrides,
  });

  it('stays quiet when the writer was here yesterday', () => {
    expect(sceneMemoryIsWorthShowing(memory({ objective: 'Conseguir la llave' }), now)).toBe(false);
  });

  it('shows after a real absence when there is something to recall', () => {
    expect(sceneMemoryIsWorthShowing(
      memory({ lastEditedAt: '2026-07-20T00:00:00.000Z', objective: 'Conseguir la llave' }),
      now,
    )).toBe(true);
  });

  it('stays quiet after an absence when the scene holds no context', () => {
    expect(sceneMemoryIsWorthShowing(memory({ lastEditedAt: '2026-07-20T00:00:00.000Z' }), now))
      .toBe(false);
  });

  it('always surfaces unresolved revision marks', () => {
    expect(sceneMemoryIsWorthShowing(memory({ openRevisionMarks: 2 }), now)).toBe(true);
  });

  it('stays quiet for a scene that was never edited', () => {
    expect(sceneMemoryIsWorthShowing(memory({ lastEditedAt: null, objective: 'x' }), now)).toBe(false);
  });
});

describe('canPin', () => {
  const pin = (scope: ContextualPin['scope']): ContextualPin => ({
    id: crypto.randomUUID(),
    scope,
    ownerId: 'owner',
    ref: { kind: 'ENTITY', id: 'e', label: 'Elena', route: null },
    note: '',
    pinnedAt: '2026-08-09T00:00:00.000Z',
  });

  it('allows pinning below the cap', () => {
    expect(canPin([pin('SESSION')], 'SESSION')).toBe(true);
  });

  it('counts each scope separately', () => {
    const full = Array.from({ length: MAX_PINS_PER_SCOPE }, () => pin('SCENE'));
    expect(canPin(full, 'SCENE')).toBe(false);
    expect(canPin(full, 'SESSION')).toBe(true);
  });
});

describe('sortHealthSignals', () => {
  const signal = (
    id: string,
    severity: ProjectHealthSignal['severity'],
    count: number,
  ): ProjectHealthSignal => ({
    id,
    category: 'STRUCTURE',
    severity,
    summary: id,
    count,
    action: null,
  });

  it('surfaces the most urgent first, then the largest count', () => {
    const sorted = sortHealthSignals([
      signal('info', 'INFO', 40),
      signal('attention-small', 'ATTENTION', 1),
      signal('urgent', 'URGENT', 1),
      signal('attention-big', 'ATTENTION', 9),
    ]);

    expect(sorted.map(item => item.id)).toEqual([
      'urgent',
      'attention-big',
      'attention-small',
      'info',
    ]);
  });
});
