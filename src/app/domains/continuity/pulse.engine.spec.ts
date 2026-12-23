import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ContinuityContext } from './continuity.models';
import { analyzePulse } from './pulse.engine';

/**
 * The pulse describes; it never judges. These tests hold that line as much as
 * they check the arithmetic — a cast that thins in act three is a decision,
 * and the shapes here must not quietly turn it into a defect.
 *
 * The fixture is the real `continuity_snapshot` output, captured from a work
 * built in a rolled-back transaction.
 */

const snapshot = JSON.parse(
  readFileSync(
    join(process.cwd(), 'src', 'app', 'domains', 'continuity', 'continuity.snapshot.fixture.json'),
    'utf8',
  ),
) as ContinuityContext;

const context = (patch: Partial<ContinuityContext> = {}): ContinuityContext => ({
  documents: [], entities: [], mentions: [], events: [], threads: [], ...patch,
});

describe('presence', () => {
  const pulse = analyzePulse(snapshot);

  it('gives every character one cell per chapter, in manuscript order', () => {
    const elena = pulse.presence.find(row => row.name === 'Elena')!;
    expect(elena.cells).toHaveLength(snapshot.documents.length);
    expect(elena.cells.map(cell => cell.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('counts a chapter once even when the pair carries two roles', () => {
    // Elena is both MENTIONED and POV in chapter 3 — two rows in
    // `document_entity_links`, one appearance.
    const elena = pulse.presence.find(row => row.name === 'Elena')!;
    expect(elena.appearances).toBe(4);
    expect(elena.cells.filter(cell => cell.present).map(cell => cell.order)).toEqual([1, 2, 3, 7]);
  });

  it('separates narrating from merely appearing', () => {
    const elena = pulse.presence.find(row => row.name === 'Elena')!;
    expect(elena.viewpoints).toBe(1);
    expect(elena.cells.find(cell => cell.order === 3)!.viewpoint).toBe(true);
    expect(elena.cells.find(cell => cell.order === 1)!.viewpoint).toBe(false);
  });

  it('records where each arc opens and closes', () => {
    const marcus = pulse.presence.find(row => row.name === 'Marcus')!;
    expect(marcus.firstOrder).toBe(1);
    expect(marcus.lastOrder).toBe(3);
  });

  it('leads with whoever carries the most chapters', () => {
    expect(pulse.presence[0].name).toBe('Elena');
  });

  it('leaves objects out of the cast', () => {
    // A dagger has no arc to draw; the continuity report speaks for it.
    expect(pulse.presence.map(row => row.name)).not.toContain('Puñal de obsidiana');
  });

  it('omits a character the manuscript never mentions', () => {
    // An empty stripe says nothing, and `NEVER_MENTIONED` already reports it.
    expect(pulse.presence.map(row => row.name)).not.toContain('Nadie');
  });
});

describe('threads and chapters', () => {
  const pulse = analyzePulse(snapshot);

  it('marks a thread active wherever any of its members appear', () => {
    const thread = pulse.threads[0];
    expect(thread.name).toContain('traición de Aldo');
    expect(thread.activeChapters).toBe(3);
    expect(thread.cells.filter(cell => cell.present).map(cell => cell.order)).toEqual([1, 2, 3]);
  });

  it('counts the cast of each chapter', () => {
    const third = pulse.chapters.find(chapter => chapter.order === 3)!;
    expect(third.castSize).toBe(2);
    const tenth = pulse.chapters.find(chapter => chapter.order === 10)!;
    expect(tenth.castSize).toBe(0);
  });

  it('reports chapters nobody narrates without calling it a problem', () => {
    // Nine of ten, and that is simply what third person looks like.
    expect(pulse.chaptersWithoutViewpoint).toBe(9);
  });
});

describe('pacing', () => {
  it('uses the median so one long chapter cannot move it', () => {
    const documents = [1, 2, 3, 4, 5].map(order => ({
      id: `c${order}`, title: `Capítulo ${order}`, order,
      wordCount: order === 5 ? 40000 : 1000,
    }));
    const pulse = analyzePulse(context({ documents }));
    expect(pulse.medianChapterWords).toBe(1000);
    expect(pulse.totalWords).toBe(44000);
  });

  it('averages the two middle chapters when the count is even', () => {
    const documents = [1000, 2000, 3000, 5000].map((wordCount, index) => ({
      id: `c${index}`, title: `Capítulo ${index}`, order: index, wordCount,
    }));
    expect(analyzePulse(context({ documents })).medianChapterWords).toBe(2500);
  });
});

describe('an empty manuscript', () => {
  it('returns empty shapes rather than throwing', () => {
    const pulse = analyzePulse(context({
      entities: [{ id: 'e1', name: 'Elena', typeKey: 'CHARACTER', enumeratedFields: [] }],
    }));
    expect(pulse.chapters).toEqual([]);
    expect(pulse.presence).toEqual([]);
    expect(pulse.medianChapterWords).toBe(0);
    expect(pulse.chaptersWithoutViewpoint).toBe(0);
  });
});
