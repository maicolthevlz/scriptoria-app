import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { analyzeContinuity } from './continuity.engine';
import { ContinuityContext } from './continuity.models';

/**
 * The seam between `continuity_snapshot(uuid)` and the engine.
 *
 * The fixture is not hand-written: it is the real JSON the function returned
 * for a ten-chapter work built in a transaction and rolled back, with the
 * uuids swapped for readable aliases. Everything else is byte-for-byte what
 * Postgres produced.
 *
 * That distinction is the point. The unit tests all passed while the SQL was
 * quietly returning excerpts the contradiction rule could never fire on —
 * only running the real function against real rows showed it.
 */

const ROOT = process.cwd();

const snapshot = JSON.parse(
  readFileSync(join(ROOT, 'src', 'app', 'domains', 'continuity', 'continuity.snapshot.fixture.json'), 'utf8'),
) as ContinuityContext;

describe('the snapshot the database actually returns', () => {
  it('arrives in the shape the engine declares', () => {
    // Field names cross a language boundary here: SQL builds camelCase by
    // hand, so a rename on either side goes unnoticed until something is
    // silently undefined and every rule quietly stops firing.
    expect(snapshot.documents[0]).toMatchObject({
      id: expect.any(String),
      title: expect.any(String),
      order: expect.any(Number),
      wordCount: expect.any(Number),
    });
    expect(snapshot.entities.map(entity => entity.typeKey)).toContain('CHARACTER');
    expect(snapshot.mentions[0]).toMatchObject({
      documentId: expect.any(String),
      entityId: expect.any(String),
    });
    expect(snapshot.events[0]).toMatchObject({ sortValue: expect.any(Number), roles: expect.any(Object) });
    expect(snapshot.threads[0]).toMatchObject({ name: expect.any(String), entityIds: expect.any(Array) });
  });

  it('carries the enumerated field with its whole vocabulary', () => {
    const elena = snapshot.entities.find(entity => entity.name === 'Elena')!;
    expect(elena.enumeratedFields).toHaveLength(1);
    expect(elena.enumeratedFields[0]).toMatchObject({ label: 'Ojos', value: 'verdes' });
    expect(elena.enumeratedFields[0].vocabulary).toContain('azules');
  });

  it('reaches past the sentence that names her, because prose uses pronouns', () => {
    // «Elena volvió sola. Sus ojos azules no delataban nada.» The trait is in
    // the second sentence. The first version of the SQL stopped at the first
    // and the contradiction rule was dead on arrival.
    const seventh = snapshot.documents.find(document => document.order === 7)!;
    const elena = snapshot.entities.find(entity => entity.name === 'Elena')!;
    const mention = snapshot.mentions.find(
      item => item.documentId === seventh.id && item.entityId === elena.id,
    )!;
    expect(mention.excerpts).toHaveLength(2);
    expect(mention.excerpts![1]).toContain('ojos azules');
  });

  it('stops at the sentence that names somebody else', () => {
    // «Elena cruzó el patio. Sus ojos verdes buscaban a Marcus…» — the second
    // sentence names Marcus, so it must not be read as Elena's. Widening the
    // window without this guard would invent contradictions.
    const third = snapshot.documents.find(document => document.order === 3)!;
    const elena = snapshot.entities.find(entity => entity.name === 'Elena')!;
    const mention = snapshot.mentions.find(
      item => item.documentId === third.id && item.entityId === elena.id,
    )!;
    expect(mention.excerpts).toEqual(['Elena cruzó el patio.']);
  });
});

describe('the engine over that snapshot', () => {
  const findings = analyzeContinuity(snapshot);
  const of = (kind: string) => findings.filter(finding => finding.kind === kind);

  it('catches Elena on stage after the chapter that kills her', () => {
    const afterExit = of('APPEARANCE_AFTER_EXIT');
    expect(afterExit).toHaveLength(1);
    expect(afterExit[0].severity).toBe('ALERT');
    expect(afterExit[0].detail).toContain('La caída de Elena');
    expect(afterExit[0].detail).toContain('Capítulo 7');
  });

  it('catches the eyes changing colour', () => {
    const contradiction = of('FIELD_CONTRADICTION');
    expect(contradiction).toHaveLength(1);
    expect(contradiction[0].title).toContain('Elena');
    expect(contradiction[0].detail).toContain('verdes');
    expect(contradiction[0].detail).toContain('azules');
  });

  it('catches the dagger nobody picks up again', () => {
    const once = of('MENTIONED_ONCE');
    expect(once.map(finding => finding.title).join(' ')).toContain('Puñal');
  });

  it('catches the character who exists only in the bible', () => {
    expect(of('NEVER_MENTIONED').map(finding => finding.title).join(' ')).toContain('Nadie');
  });

  it('catches Marcus dropping out, and the thread going cold with him', () => {
    expect(of('LONG_ABSENCE').map(finding => finding.title).join(' ')).toContain('Marcus');
    expect(of('DORMANT_THREAD').map(finding => finding.title).join(' ')).toContain('traición de Aldo');
  });

  it('leads with what is probably wrong', () => {
    expect(findings[0].severity).toBe('ALERT');
    expect(findings.filter(finding => finding.severity === 'ALERT')).toHaveLength(2);
  });

  it('says nothing about Marcus changing colour, because he has no such field', () => {
    // His chapter-3 excerpt contains «ojos verdes», which is Elena's trait in
    // Elena's sentence. Without an enumerated field of his own there is
    // nothing to contradict, and inventing one would be the classic false
    // positive.
    expect(of('FIELD_CONTRADICTION').every(finding => finding.title.includes('Elena'))).toBe(true);
  });
});
