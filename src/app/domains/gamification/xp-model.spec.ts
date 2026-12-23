import { describe, expect, it } from 'vitest';

import {
  LEVEL_MILESTONES,
  MAX_LEVEL,
  XP_SOURCE_LABEL,
  grantsFor,
  levelFromXp,
  simulateXpCurve,
  totalXp,
  xpForLevel,
  xpToReachLevel,
} from './xp-model';

/**
 * Dos cosas se fijan aquí: que el XP tenga **más de una fuente** —antes solo
 * lo daban los logros— y que la curva suba de verdad al avanzar. Un nivel 40
 * que llega solo no significa nada.
 */

const totales = (patch: Partial<Parameters<typeof grantsFor>[0]> = {}) => grantsFor({
  words: 0, chapters: 0, sessions: 0, streakDays: 0, revisions: 0, achievementXp: 0, ...patch,
});

describe('el XP viene de varios sitios', () => {
  it('las palabras dan XP', () => {
    // Lo que faltaba: escribir mil palabras no daba absolutamente nada.
    const grants = totales({ words: 1000 });
    expect(grants).toHaveLength(1);
    expect(grants[0].source).toBe('WORDS');
    expect(grants[0].amount).toBe(50);
  });

  it('cuenta por centenas y no premia las sobras', () => {
    // 149 palabras son una centena, no una y media.
    expect(totalXp(totales({ words: 149 }))).toBe(5);
    expect(totalXp(totales({ words: 99 }))).toBe(0);
  });

  it('la racha vale más por día que una sesión suelta', () => {
    // Volver mañana es lo difícil, y es lo único que la racha exige.
    const racha = totalXp(totales({ streakDays: 1 }));
    const sesion = totalXp(totales({ sessions: 1 }));
    expect(racha * 2).toBeGreaterThan(sesion);
  });

  it('reparte entre todas las fuentes activas', () => {
    const grants = totales({ words: 500, chapters: 2, sessions: 3, streakDays: 7, revisions: 1, achievementXp: 100 });
    expect(new Set(grants.map(g => g.source)).size).toBe(6);
  });

  it('no lista lo que vale cero', () => {
    // Una lista con «0 capítulos» solo dice lo que no has hecho.
    expect(totales({ words: 300 }).every(g => g.amount > 0)).toBe(true);
  });

  it('ordena de mayor a menor', () => {
    // Quien mira el desglose quiere ver de dónde viene el grueso.
    const grants = totales({ words: 200, chapters: 5, streakDays: 1 });
    const cantidades = grants.map(g => g.amount);
    expect(cantidades).toEqual([...cantidades].sort((a, b) => b - a));
  });

  it('concuerda en singular', () => {
    expect(totales({ chapters: 1 })[0].detail).toBe('1 capítulo');
    expect(totales({ chapters: 2 })[0].detail).toBe('2 capítulos');
  });

  it('cada fuente tiene nombre para enseñar', () => {
    for (const grant of totales({ words: 100, chapters: 1, sessions: 1, streakDays: 1, revisions: 1, achievementXp: 5 })) {
      expect(XP_SOURCE_LABEL[grant.source]).toBeTruthy();
    }
  });

  it('no se rompe con números negativos', () => {
    expect(totalXp(totales({ words: -500 }))).toBe(0);
  });
});

describe('la curva se empina al subir', () => {
  it('los primeros niveles siguen a tiro', () => {
    // Si el nivel 2 costara mil, nadie llegaría al 3.
    expect(xpForLevel(1)).toBeLessThanOrEqual(60);
    expect(xpForLevel(2)).toBeLessThan(200);
  });

  it('cada nivel cuesta más que el anterior', () => {
    for (let level = 1; level < MAX_LEVEL - 1; level++) {
      expect(xpForLevel(level + 1)).toBeGreaterThan(xpForLevel(level));
    }
  });

  it('sube más deprisa que la curva anterior', () => {
    // La vieja era 50·n^1.3: del 10 al 40 solo se multiplicaba por cinco.
    const vieja = (n: number) => Math.floor(50 * Math.pow(n, 1.3));
    const saltoViejo = vieja(40) / vieja(10);
    const saltoNuevo = xpForLevel(40) / xpForLevel(10);
    expect(saltoNuevo).toBeGreaterThan(saltoViejo);
  });

  it('pero no se convierte en un muro', () => {
    // El objetivo es que llegar al 30 se note, no que sea inalcanzable.
    expect(xpToReachLevel(30)).toBeLessThan(200_000);
  });

  it('no se rompe con un nivel imposible', () => {
    expect(xpForLevel(0)).toBeGreaterThan(0);
    expect(xpForLevel(Number.NaN)).toBeGreaterThan(0);
  });
});

describe('el progreso dentro del nivel', () => {
  it('empieza en el uno', () => {
    const progress = levelFromXp(0);
    expect(progress.level).toBe(1);
    expect(progress.intoLevel).toBe(0);
  });

  it('sube justo al pagar el coste', () => {
    const coste = xpForLevel(1);
    expect(levelFromXp(coste - 1).level).toBe(1);
    expect(levelFromXp(coste).level).toBe(2);
  });

  it('cuadra con el XP total necesario', () => {
    // Si estas dos discreparan, la barra diría una cosa y el nivel otra.
    for (const level of [2, 5, 12, 30]) {
      expect(levelFromXp(xpToReachLevel(level)).level).toBe(level);
    }
  });

  it('dice cuánto falta', () => {
    const progress = levelFromXp(xpToReachLevel(6) + 10);
    expect(progress.level).toBe(6);
    expect(progress.intoLevel).toBe(10);
    expect(progress.remaining).toBe(progress.levelCost - 10);
  });

  it('la proporción se queda entre cero y uno', () => {
    for (const xp of [0, 59, 60, 5_000, 900_000]) {
      const ratio = levelFromXp(xp).ratio;
      expect(ratio).toBeGreaterThanOrEqual(0);
      expect(ratio).toBeLessThanOrEqual(1);
    }
  });

  it('no se cuelga con un XP absurdo', () => {
    // El nivel narrativo termina; el XP sobrante no crea rangos fantasma.
    const progress = levelFromXp(Number.MAX_SAFE_INTEGER);
    expect(progress.level).toBe(MAX_LEVEL);
    expect(progress.remaining).toBe(0);
    expect(progress.ratio).toBe(1);
  });

  it('trata un XP negativo como cero', () => {
    expect(levelFromXp(-400).level).toBe(1);
  });
});

describe('simulación completa de la curva', () => {
  it('produce exactamente los 50 niveles y un terminal sin siguiente coste', () => {
    const curve = simulateXpCurve();
    expect(curve).toHaveLength(MAX_LEVEL);
    expect(curve[0]).toMatchObject({ level: 1, cumulativeXp: 0 });
    expect(curve.at(-1)).toMatchObject({ level: MAX_LEVEL, cost: 0, milestone: true });
  });

  it('mantiene acumulados continuos y compatibles con xpToReachLevel', () => {
    const curve = simulateXpCurve();
    for (const point of curve) {
      expect(point.cumulativeXp).toBe(xpToReachLevel(point.level));
    }
  });

  it('marca todos y solo los milestones declarados', () => {
    const marked = simulateXpCurve().filter(point => point.milestone).map(point => point.level);
    expect(marked).toEqual(LEVEL_MILESTONES);
  });

  it('hace rápido el inicio, moderado el medio y exigente el cierre', () => {
    const curve = simulateXpCurve();
    expect(curve[4]!.cumulativeXp).toBeLessThan(1_200);
    expect(curve[24]!.cumulativeXp).toBeGreaterThan(50_000);
    expect(curve[49]!.cumulativeXp).toBeGreaterThan(curve[24]!.cumulativeXp * 5);
  });
});
