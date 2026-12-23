import { describe, expect, it } from 'vitest';

import {
  MAX_DAILY_GOAL,
  MIN_DAILY_GOAL,
  RESCUE_WORDS,
  dailyGoal,
  habitualDailyWords,
  wordsToRescue,
} from './daily-goal';

/**
 * La meta que se puede cumplir un martes malo.
 *
 * Lo que se fija aquí es que un día heroico no suba el listón, que los días en
 * blanco no lo hundan, y que cincuenta palabras salven el día — que es la
 * regla de la que depende todo lo demás.
 */

const TODAY = '2026-08-26';

const days = (...words: number[]) =>
  words.map((wordsWritten, index) => ({
    date: `2026-08-${String(index + 1).padStart(2, '0')}`,
    wordsWritten,
  }));

describe('la costumbre', () => {
  it('es la mediana de los días que escribe', () => {
    expect(habitualDailyWords(days(100, 200, 300, 400, 500), TODAY)).toBe(300);
  });

  it('un domingo heroico no le sube el listón al resto del mes', () => {
    // Con promedio saldría 1080; con mediana, 300. La media la fija el día
    // raro, y una meta fijada por el día raro se incumple todos los demás.
    expect(habitualDailyWords(days(200, 250, 300, 350, 4300), TODAY)).toBe(300);
  });

  it('los días en blanco no cuentan, o la meta sería cero', () => {
    // Quien escribe cuatro días de nueve tiene una mediana de 550, no de 0.
    expect(habitualDailyWords(days(0, 0, 400, 0, 500, 0, 600, 0, 700), TODAY)).toBe(550);
  });

  it('sin muestra suficiente no se inventa una costumbre', () => {
    expect(habitualDailyWords(days(300, 400), TODAY)).toBeNull();
    expect(habitualDailyWords([], TODAY)).toBeNull();
  });

  it('no mira lo de hoy: la meta de hoy no puede salir de hoy', () => {
    const withToday = [...days(400, 400, 400, 400), { date: TODAY, wordsWritten: 9000 }];
    expect(habitualDailyWords(withToday, TODAY)).toBe(400);
  });
});

describe('la meta del día', () => {
  it('es alcanzable en un día normal, no en el mejor', () => {
    // Mediana 500 → 400. Se pide cuatro quintos de lo habitual.
    const goal = dailyGoal({ days: days(300, 400, 500, 600, 700), today: TODAY, weeklyWords: 3000, writtenToday: 0 });
    expect(goal.words).toBe(400);
    expect(goal.source).toBe('ADAPTIVE');
  });

  it('sin costumbre reparte la meta semanal que ya había pedido', () => {
    const goal = dailyGoal({ days: [], today: TODAY, weeklyWords: 3500, writtenToday: 0 });
    expect(goal.words).toBe(500);
    expect(goal.source).toBe('CONFIGURED');
  });

  it('redondea a algo que suene a persona y no a hoja de cálculo', () => {
    const goal = dailyGoal({ days: days(487, 487, 487, 487), today: TODAY, weeklyWords: 3000, writtenToday: 0 });
    expect(goal.words % 25).toBe(0);
  });

  it('no baja del suelo ni sube del techo', () => {
    const tiny = dailyGoal({ days: days(10, 10, 10, 10), today: TODAY, weeklyWords: 100, writtenToday: 0 });
    expect(tiny.words).toBe(MIN_DAILY_GOAL);

    const huge = dailyGoal({ days: days(90000, 90000, 90000, 90000), today: TODAY, weeklyWords: 999999, writtenToday: 0 });
    expect(huge.words).toBe(MAX_DAILY_GOAL);
  });
});

describe('el mínimo de rescate', () => {
  const base = { days: days(500, 500, 500, 500), today: TODAY, weeklyWords: 3000 };

  it('cincuenta palabras salvan el día', () => {
    const goal = dailyGoal({ ...base, writtenToday: RESCUE_WORDS });
    expect(goal.outcome).toBe('RESCUED');
  });

  it('por debajo, el día sigue pendiente', () => {
    expect(dailyGoal({ ...base, writtenToday: 49 }).outcome).toBe('PENDING');
    expect(dailyGoal({ ...base, writtenToday: 0 }).outcome).toBe('PENDING');
  });

  it('y la meta cumplida sigue siendo la meta', () => {
    // El rescate no devalúa la meta: son dos listones, no uno rebajado.
    const goal = dailyGoal({ ...base, writtenToday: 400 });
    expect(goal.outcome).toBe('MET');
    expect(goal.words).toBe(400);
  });

  it('dice lo que falta para salvarlo, que es un empujón, no un reproche', () => {
    expect(wordsToRescue(dailyGoal({ ...base, writtenToday: 20 }))).toBe(30);
    expect(wordsToRescue(dailyGoal({ ...base, writtenToday: 300 }))).toBe(0);
  });

  it('el avance nunca pasa del cien por cien', () => {
    expect(dailyGoal({ ...base, writtenToday: 100000 }).percent).toBe(100);
  });
});
