/**
 * Pruebas del adaptador de contexto.
 *
 * El motor ya está probado por su cuenta; lo que se verifica aquí es la
 * traducción de datos reales a su entrada, que es donde se cuelan los errores
 * silenciosos: un día mal contado no rompe nada, solo hace que la aplicación
 * le diga al escritor algo que no es verdad.
 */

import { describe, expect, it } from 'vitest';

import { ActivityDay, DEFAULT_WRITING_GOALS } from '../gamification/gamification.models';
import {
  ChallengeGamificationSnapshot,
  composeChallengeContext,
  daysSinceLastActivity,
} from './challenge-context';
import { generateDailyChallenges } from './challenge-engine';

const NOW = new Date('2026-07-31T12:00:00Z');
const TODAY = '2026-07-31';

function day(date: string, wordsWritten: number): ActivityDay {
  return { date, activityCount: 1, wordsWritten, activeSeconds: 0, sessionsCompleted: 1, revisionsResolved: 0 };
}

function gamification(overrides: Partial<ChallengeGamificationSnapshot> = {}): ChallengeGamificationSnapshot {
  return {
    currentStreak: 3,
    lastActiveDate: TODAY,
    goals: DEFAULT_WRITING_GOALS,
    activityDays: [],
    todayActiveSeconds: 0,
    ...overrides,
  };
}

function compose(overrides: Partial<ChallengeGamificationSnapshot> = {}) {
  return composeChallengeContext({
    projectId: 'p1',
    projectTitle: 'La Corona de Ceniza',
    gamification: gamification(overrides),
    now: NOW,
  });
}

// ── El día ──────────────────────────────────────────────────────────

describe('la fecha del contexto', () => {
  it('usa la misma clave UTC que produce el canal de progresión', () => {
    // Si el contexto derivara «hoy» en hora local y la actividad se indexara
    // en UTC, las palabras de esta noche se buscarían en el día equivocado.
    expect(compose().forDate).toBe(TODAY);
  });

  it('encuentra las palabras de hoy en el día que le corresponde', () => {
    const context = compose({ activityDays: [day(TODAY, 640)] });
    expect(context.wordsWrittenToday).toBe(640);
  });

  it('no confunde las de ayer con las de hoy', () => {
    const context = compose({ activityDays: [day('2026-07-30', 900)] });
    expect(context.wordsWrittenToday).toBe(0);
  });
});

// ── La ventana de siete días ────────────────────────────────────────

describe('la ventana reciente', () => {
  it('es móvil, no la semana del calendario', () => {
    // 25 de julio es sábado: cae en la semana anterior pero dentro de los
    // últimos siete días. Contar por semana natural lo perdería.
    const context = compose({ activityDays: [day('2026-07-25', 500), day(TODAY, 100)] });
    expect(context.wordsWrittenLast7Days).toBe(600);
  });

  it('deja fuera lo que ya no cabe en los siete días', () => {
    const context = compose({ activityDays: [day('2026-07-24', 5000)] });
    expect(context.wordsWrittenLast7Days).toBe(0);
  });
});

// ── Ausencia ────────────────────────────────────────────────────────

describe('los días sin aparecer', () => {
  it('cuenta la distancia real desde la última actividad', () => {
    expect(daysSinceLastActivity('2026-07-28', TODAY)).toBe(3);
  });

  it('acepta una marca de tiempo completa, no solo una fecha', () => {
    expect(daysSinceLastActivity('2026-07-29T22:14:03.000Z', TODAY)).toBe(2);
  });

  it('devuelve cero cuando nunca ha habido actividad', () => {
    // No se puede recuperar una racha que no se ha tenido.
    expect(daysSinceLastActivity(null, TODAY)).toBe(0);
  });

  it('no produce días negativos con un reloj adelantado', () => {
    expect(daysSinceLastActivity('2026-08-04', TODAY)).toBe(0);
  });

  it('nunca reprocha una ausencia a quien acaba de empezar', () => {
    // La comprobación que de verdad importa: que el motor no salude a una
    // cuenta recién creada con «Ha pasado más de una semana».
    const context = compose({ currentStreak: 0, lastActiveDate: null });
    const kinds = generateDailyChallenges(context).map(challenge => challenge.kind);
    expect(kinds).not.toContain('RECOVER_STREAK');
  });

  it('sí propone recuperar tras una ausencia real', () => {
    const context = compose({ currentStreak: 0, lastActiveDate: '2026-07-20' });
    const kinds = generateDailyChallenges(context).map(challenge => challenge.kind);
    expect(kinds).toContain('RECOVER_STREAK');
  });
});

// ── Robustez ────────────────────────────────────────────────────────

describe('la composición', () => {
  it('produce un contexto utilizable sin ninguna fuente', () => {
    const context = composeChallengeContext({ projectId: null, projectTitle: null, now: NOW });
    expect(context.projectId).toBeNull();
    expect(context.characterCount).toBe(0);
    // Las metas por defecto son reales, no ceros, así que una cuenta recién
    // creada recibe los retos de escritura básicos y nunca la lista vacía.
    expect(generateDailyChallenges(context).length).toBeGreaterThan(0);
  });

  it('no ofrece worldbuilding a quien todavía no ha escrito nada', () => {
    // El mundo es un placer que puede sustituir a la escritura. Sin
    // manuscrito en marcha, el motor no debe invitar a decorarlo.
    const context = composeChallengeContext({ projectId: 'p1', projectTitle: null, now: NOW });
    const kinds = generateDailyChallenges(context).map(challenge => challenge.kind);
    expect(kinds).not.toContain('CREATE_CHARACTER');
    expect(kinds).not.toContain('ADD_PLACE');
  });

  it('convierte los segundos de hoy en minutos enteros', () => {
    expect(compose({ todayActiveSeconds: 1_499 }).activeMinutesToday).toBe(24);
  });

  it('sanea cifras imposibles en lugar de propagarlas', () => {
    const context = compose({ currentStreak: -4, todayActiveSeconds: Number.NaN });
    expect(context.currentStreak).toBe(0);
    expect(context.activeMinutesToday).toBe(0);
  });

  it('traslada la foto del proyecto tal cual la recibe', () => {
    const context = composeChallengeContext({
      projectId: 'p1',
      projectTitle: 'La Corona de Ceniza',
      project: {
        openDocumentId: 'd9',
        openDocumentTitle: 'El juramento roto',
        openDocumentWordCount: 1_200,
        chaptersInDraft: 2,
        chaptersNeedingWork: 1,
        openFindings: 14,
        characterCount: 6,
        charactersWithoutSummary: 3,
        placeCount: 0,
        relationCount: 0,
        plotThreadCount: 0,
      },
      gamification: gamification({ activityDays: [day(TODAY, 400)] }),
      now: NOW,
    });

    expect(context.openDocumentTitle).toBe('El juramento roto');
    expect(context.openFindings).toBe(14);
    expect(context.charactersWithoutSummary).toBe(3);
  });
});
