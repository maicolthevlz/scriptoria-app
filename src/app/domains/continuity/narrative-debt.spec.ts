import { describe, expect, it } from 'vitest';

import {
  DebtDocument,
  MAX_DEBTS,
  MAX_DEBT_DAYS,
  MIN_DEBT_DAYS,
  narrativeDebts,
} from './narrative-debt';

/**
 * Lo que se fija aquí es sobre todo lo que **no** se enseña: lo de ayer, lo de
 * hace ocho meses y lo que el escritor ya dio por terminado. Un panel que
 * reclama todo es un panel que se cierra.
 */

const NOW = new Date('2026-08-26T12:00:00Z');

const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const doc = (overrides: Partial<DebtDocument> = {}): DebtDocument => ({
  id: 'doc-1',
  projectId: 'proj-1',
  projectTitle: 'El jardín de las horas',
  title: 'Capítulo 7',
  wordCount: 1840,
  updatedAt: daysAgo(3),
  writingStatus: 'DRAFT',
  ...overrides,
});

describe('cuándo callar', () => {
  it('lo de ayer no es una deuda, es trabajo en curso', () => {
    expect(narrativeDebts({ documents: [doc({ updatedAt: daysAgo(1) })], now: NOW })).toEqual([]);
    expect(MIN_DEBT_DAYS).toBe(2);
  });

  it('lo de hace medio año tampoco: eso ya no tira, avergüenza', () => {
    expect(narrativeDebts({ documents: [doc({ updatedAt: daysAgo(200) })], now: NOW })).toEqual([]);
    expect(MAX_DEBT_DAYS).toBe(45);
  });

  it('lo terminado no se vuelve a sacar', () => {
    // Reclamarlo sería no creerle al escritor cuando dijo que estaba listo.
    expect(narrativeDebts({ documents: [doc({ writingStatus: 'COMPLETE' })], now: NOW })).toEqual([]);
  });

  it('nunca más de tres', () => {
    const many = Array.from({ length: 12 }, (_, index) => doc({
      id: `doc-${index}`,
      projectId: `proj-${index}`,
      updatedAt: daysAgo(3 + index),
    }));
    expect(narrativeDebts({ documents: many, now: NOW })).toHaveLength(MAX_DEBTS);
  });

  it('ni más de dos de la misma obra, para que una novela parada no ocupe el panel', () => {
    const sameProject = Array.from({ length: 5 }, (_, index) => doc({
      id: `doc-${index}`,
      updatedAt: daysAgo(3 + index),
    }));
    const debts = narrativeDebts({ documents: sameProject, now: NOW });
    expect(debts.filter(debt => debt.projectId === 'proj-1')).toHaveLength(2);
  });
});

describe('qué se enseña primero', () => {
  it('lo reciente antes que lo viejo: todavía lo tienes en la cabeza', () => {
    const debts = narrativeDebts({
      documents: [
        doc({ id: 'viejo', projectId: 'a', updatedAt: daysAgo(30) }),
        doc({ id: 'reciente', projectId: 'b', updatedAt: daysAgo(3) }),
      ],
      now: NOW,
    });
    expect(debts[0]!.documentId).toBe('reciente');
  });

  it('un borrador empezado antes que una página en blanco', () => {
    // Hay impulso que recuperar en vez de un principio que inventar.
    const debts = narrativeDebts({
      documents: [
        doc({ id: 'blanco', projectId: 'a', wordCount: 0, writingStatus: 'NOT_STARTED' }),
        doc({ id: 'empezado', projectId: 'b', wordCount: 900 }),
      ],
      now: NOW,
    });
    expect(debts[0]!.documentId).toBe('empezado');
  });
});

describe('cómo se dice', () => {
  it('el borrador a medias', () => {
    const [debt] = narrativeDebts({ documents: [doc()], now: NOW });
    expect(debt!.kind).toBe('UNFINISHED');
    expect(debt!.message).toBe('Se quedó a medias desde hace 3 días.');
  });

  it('la página en blanco', () => {
    const [debt] = narrativeDebts({
      documents: [doc({ wordCount: 0, writingStatus: 'NOT_STARTED' })],
      now: NOW,
    });
    expect(debt!.kind).toBe('BLANK');
    expect(debt!.message).toContain('en blanco');
  });

  it('lo que el propio escritor marcó para volver', () => {
    const [debt] = narrativeDebts({
      documents: [doc({ writingStatus: 'NEEDS_WORK' })],
      now: NOW,
    });
    expect(debt!.kind).toBe('NEEDS_WORK');
    expect(debt!.message).toContain('marcaste');
  });

  it('no inventa detalles que no tiene', () => {
    // Se sabe cuántos días lleva y si tiene palabras. «A mitad de frase»
    // sonaría mejor y sería mentira la mitad de las veces.
    const [debt] = narrativeDebts({ documents: [doc()], now: NOW });
    expect(debt!.message).not.toMatch(/frase|palabra/iu);
  });

  it('lleva la obra y el capítulo, porque quien tiene tres novelas necesita saber cuál', () => {
    const [debt] = narrativeDebts({ documents: [doc()], now: NOW });
    expect(debt!.projectTitle).toBe('El jardín de las horas');
    expect(debt!.title).toBe('Capítulo 7');
  });
});
