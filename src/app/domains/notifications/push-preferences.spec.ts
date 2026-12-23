import { describe, expect, it } from 'vitest';

import { DEFAULT_GLOBAL_SETTINGS, GlobalSettings, normalizeGlobalSettings } from '../settings/global-settings.models';
import { hasQuietHours, toPushPreferences } from './push-preferences';

/**
 * El puente entre lo que el usuario marca y lo que el servidor consulta.
 *
 * El defecto que estas pruebas fijan: `notification_preferences` no la
 * escribía nadie, así que `notify-send` veía siempre los valores por defecto
 * —todo activado— y enviaba el push aunque el usuario lo hubiera desactivado.
 * El aviso llegaba al teléfono y sólo entonces el cliente decidía no
 * mostrarlo, que es filtrar después de entregar, no un opt-out.
 */

function settings(overrides: Partial<GlobalSettings> = {}): GlobalSettings {
  return { ...DEFAULT_GLOBAL_SETTINGS, ...overrides };
}

describe('proyección de preferencias', () => {
  it('por defecto no silencia nada', () => {
    const projected = toPushPreferences(settings());

    expect(projected).toMatchObject({
      challenge: true, streak: true, goals: true,
      writing: true, rewards: true, account: true,
    });
  });

  it('desactivar la racha impide el envío desde el servidor', () => {
    const projected = toPushPreferences(settings({ notifyStreak: false }));

    expect(projected.streak).toBe(false);
    // Y no arrastra a las demás: silenciar una categoría no puede silenciar
    // avisos que el usuario sí quiere.
    expect(projected.rewards).toBe(true);
    expect(projected.account).toBe(true);
  });

  it('objetivos gobierna también el reto diario', () => {
    // Son la misma intención —«recuérdame lo que me propuse»— y no hay dos
    // interruptores. Dejar `challenge` en true cuando el usuario apagó los
    // objetivos seguiría enviándole recordatorios que rechazó.
    const projected = toPushPreferences(settings({ notifyObjectives: false }));

    expect(projected.challenge).toBe(false);
    expect(projected.goals).toBe(false);
  });

  it('una recompensa exige logros y recompensas activos', () => {
    expect(toPushPreferences(settings({ notifyAchievements: false })).rewards).toBe(false);
    expect(toPushPreferences(settings({ notifyRewards: false })).rewards).toBe(false);
    expect(toPushPreferences(settings()).rewards).toBe(true);
  });

  it('el interruptor de sistema cubre revisión, copia y cuenta', () => {
    const projected = toPushPreferences(settings({ notifySyncErrors: false }));

    expect(projected.writing).toBe(false);
    expect(projected.account).toBe(false);
  });

  it('publica la zona horaria, sin la cual la franja de silencio no existe', () => {
    const projected = toPushPreferences(settings({ timezone: 'America/Sao_Paulo' }));

    expect(projected.timezone).toBe('America/Sao_Paulo');
  });

  it('cubre todas las categorías que el servidor consulta', () => {
    // Si mañana se añade una columna a `notification_preferences` y no se
    // proyecta, el servidor leería su valor por defecto —activado— y el
    // usuario no tendría forma de apagarla.
    const projected = toPushPreferences(settings());

    expect(Object.keys(projected).sort()).toEqual([
      'account', 'challenge', 'goals', 'quietHoursEnd', 'quietHoursStart',
      'rewards', 'streak', 'timezone', 'writing',
    ]);
  });
});

describe('franja de silencio', () => {
  it('no existe mientras el usuario no la defina', () => {
    expect(hasQuietHours(toPushPreferences(settings()))).toBe(false);
  });

  it('se publica cuando tiene dos extremos distintos', () => {
    const projected = toPushPreferences(settings({ quietHoursStart: 22, quietHoursEnd: 8 }));

    expect(hasQuietHours(projected)).toBe(true);
    expect([projected.quietHoursStart, projected.quietHoursEnd]).toEqual([22, 8]);
  });

  it('una franja de extremos iguales no silencia el día entero', () => {
    // `22 → 22` es una franja vacía. Leerla como completa dejaría al usuario
    // sin ningún aviso sin haberlo pedido.
    expect(hasQuietHours(toPushPreferences(settings({ quietHoursStart: 22, quietHoursEnd: 22 })))).toBe(false);
  });

  it('descarta horas imposibles en vez de recortarlas', () => {
    // Recortar un 25 a 23 inventaría un silencio que nadie configuró.
    const normalized = normalizeGlobalSettings({ quietHoursStart: 25, quietHoursEnd: -3 });

    expect(normalized.quietHoursStart).toBeNull();
    expect(normalized.quietHoursEnd).toBeNull();
  });

  it('sobrevive a un valor corrupto en preferencias guardadas', () => {
    const normalized = normalizeGlobalSettings({ quietHoursStart: 'medianoche', quietHoursEnd: 8.5 });

    expect(normalized.quietHoursStart).toBeNull();
    expect(normalized.quietHoursEnd).toBeNull();
  });
});
