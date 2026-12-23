import { describe, expect, it } from 'vitest';

import {
  DAYS_PER_SHIELD,
  MAX_SHIELDS,
  daysToNextShield,
  hoursLeftInStreakDay,
  shieldMilestones,
  shieldSituation,
  shiftDay,
} from './streak-shield';

/**
 * El escudo cubre un día y solo el de ayer. Lo que se fija aquí es
 * exactamente eso: que no tape agujeros de dos días, que no se gaste al aire,
 * y que quien escribió hoy después de fallar ayer siga pudiendo unir su racha.
 */

const situation = (input: {
  today?: string;
  active?: string[];
  frozen?: string[];
  streak?: number;
  shields?: number;
}) => shieldSituation({
  today: input.today ?? '2026-08-26',
  activeDates: new Set(input.active ?? []),
  frozenDates: new Set(input.frozen ?? []),
  currentStreak: input.streak ?? 0,
  shields: input.shields ?? 0,
});

describe('ganar escudos', () => {
  it('un hito cada siete días escritos', () => {
    expect(shieldMilestones(6)).toBe(0);
    expect(shieldMilestones(7)).toBe(1);
    expect(shieldMilestones(13)).toBe(1);
    expect(shieldMilestones(14)).toBe(2);
  });

  it('el contador de hitos no tiene tope, el inventario sí', () => {
    // Si el contador se capara, quien lleva mil días escritos no volvería a
    // ganar un escudo nunca. Lo limitado es cuántos se guardan a la vez.
    expect(shieldMilestones(700)).toBe(100);
    expect(MAX_SHIELDS).toBe(3);
  });

  it('sin días escritos no hay nada que ganar', () => {
    expect(shieldMilestones(0)).toBe(0);
    expect(shieldMilestones(-3)).toBe(0);
    expect(shieldMilestones(Number.NaN)).toBe(0);
  });

  it('los hitos no retroceden aunque la racha se rompa', () => {
    // Es la razón de contar días escritos y no racha: romperla y recuperarla
    // con un escudo volvería a conceder los hitos, y un escudo compraría tres.
    const before = shieldMilestones(30);
    const afterBreakAndRepair = shieldMilestones(31);
    expect(afterBreakAndRepair).toBeGreaterThanOrEqual(before);
  });

  it('dice cuánto falta para el siguiente', () => {
    expect(daysToNextShield(0)).toBe(DAYS_PER_SHIELD);
    expect(daysToNextShield(5)).toBe(2);
    expect(daysToNextShield(7)).toBe(7);
  });
});

describe('fechas', () => {
  it('retrocede cruzando el mes', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('y el año bisiesto', () => {
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29');
  });
});

describe('la situación de la racha', () => {
  it('quien ya escribió hoy está a salvo', () => {
    const s = situation({ active: ['2026-08-26', '2026-08-25'], streak: 12 });
    expect(s.state).toBe('SAFE');
    expect(s.repairDate).toBeNull();
  });

  it('quien escribió ayer y hoy no, está en riesgo', () => {
    // Aquí no hay nada que reparar todavía: solo hay que escribir.
    const s = situation({ active: ['2026-08-25', '2026-08-24'], streak: 12, shields: 2 });
    expect(s.state).toBe('AT_RISK');
    expect(s.repairDate).toBeNull();
    expect(s.atStake).toBe(12);
  });

  it('quien falló ayer puede taparlo con un escudo', () => {
    const s = situation({ active: ['2026-08-24', '2026-08-23'], streak: 0, shields: 1 });
    expect(s.state).toBe('LOST');
    expect(s.repairDate).toBe('2026-08-25');
  });

  it('sin escudos no se ofrece nada', () => {
    const s = situation({ active: ['2026-08-24'], streak: 0, shields: 0 });
    expect(s.repairDate).toBeNull();
  });

  it('un escudo no tapa un agujero de dos días', () => {
    // Faltan el 24 y el 25: la racha ya se rompió y taparlo sería mentir.
    const s = situation({ active: ['2026-08-23'], streak: 0, shields: 3 });
    expect(s.repairDate).toBeNull();
    expect(s.state).toBe('NO_STREAK');
  });

  it('tampoco se gasta al aire cuando no hay nada al otro lado', () => {
    const s = situation({ active: [], streak: 0, shields: 3 });
    expect(s.repairDate).toBeNull();
  });

  it('quien escribió hoy tras fallar ayer todavía puede unir su racha', () => {
    // El caso donde el escudo vale más: une la racha vieja con la de hoy en
    // lugar de dejar dos trozos.
    const s = situation({ active: ['2026-08-26', '2026-08-24', '2026-08-23'], streak: 1, shields: 1 });
    expect(s.state).toBe('SAFE');
    expect(s.repairDate).toBe('2026-08-25');
  });

  it('un día ya cubierto cuenta como escrito y no se cubre dos veces', () => {
    const s = situation({
      active: ['2026-08-24'], frozen: ['2026-08-25'], streak: 5, shields: 2,
    });
    expect(s.state).toBe('AT_RISK');
    expect(s.repairDate).toBeNull();
  });

  it('sin historia no inventa una racha que perder', () => {
    const s = situation({});
    expect(s.state).toBe('NO_STREAK');
    expect(s.atStake).toBe(0);
  });
});

describe('las horas que quedan', () => {
  it('cuenta contra la medianoche UTC, que es donde corta la racha', () => {
    // El día de actividad se sella en UTC para todo el mundo. Contar contra la
    // medianoche local daría una cifra tranquilizadora y falsa.
    expect(hoursLeftInStreakDay(new Date('2026-08-26T21:00:00Z'))).toBe(3);
    expect(hoursLeftInStreakDay(new Date('2026-08-26T02:00:00Z'))).toBe(22);
  });

  it('redondea hacia arriba para no prometer menos tiempo del que hay', () => {
    expect(hoursLeftInStreakDay(new Date('2026-08-26T22:30:00Z'))).toBe(2);
  });

  it('nunca devuelve un número fuera de rango', () => {
    for (let hour = 0; hour < 24; hour++) {
      const value = hoursLeftInStreakDay(new Date(Date.UTC(2026, 7, 26, hour, 30)));
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(24);
    }
  });
});
