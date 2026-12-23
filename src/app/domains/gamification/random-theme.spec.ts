import { describe, expect, it } from 'vitest';

import {
  RANDOM_THEME_HOURS,
  RANDOM_THEME_ROTATION_MS,
  msUntilNextRotation,
  pickRandomTheme,
  randomThemeActive,
  remainingLabel,
  remainingMs,
} from './random-theme';

const AHORA = new Date('2026-08-27T10:00:00.000Z');

describe('la ventana de doce horas', () => {
  it('dura lo que promete', () => {
    expect(RANDOM_THEME_HOURS).toBe(12);
  });

  it('está viva mientras no llegue su hora', () => {
    expect(randomThemeActive('2026-08-27T22:00:00.000Z', AHORA)).toBe(true);
  });

  it('deja de estarlo justo al vencer', () => {
    // Ni un minuto de propina: el escritor pagó doce horas con un anuncio y
    // regalarle más devalúa el siguiente.
    expect(randomThemeActive('2026-08-27T10:00:00.000Z', AHORA)).toBe(false);
  });

  it('trata como apagado lo que no es una fecha', () => {
    // El valor llega del servidor y de IndexedDB. Una cadena rota no puede
    // encender un modo que nadie pagó.
    expect(randomThemeActive(null, AHORA)).toBe(false);
    expect(randomThemeActive('mañana', AHORA)).toBe(false);
    expect(randomThemeActive('', AHORA)).toBe(false);
  });

  it('no devuelve tiempo negativo', () => {
    expect(remainingMs('2026-08-27T09:00:00.000Z', AHORA)).toBe(0);
  });
});

describe('lo que queda, en palabras', () => {
  it('cuenta horas cuando quedan horas', () => {
    expect(remainingLabel('2026-08-27T15:00:00.000Z', AHORA)).toBe('Quedan 5 horas');
  });

  it('redondea la hora hacia arriba en vez de recortarla', () => {
    // Hora y media es «quedan 2 horas», no «queda 1»: contar de menos hace que
    // el escritor crea que se le acaba antes de tiempo.
    expect(remainingLabel('2026-08-27T11:30:00.000Z', AHORA)).toBe('Quedan 2 horas');
  });

  it('la última hora se cuenta en minutos, que es lo que se nota', () => {
    expect(remainingLabel('2026-08-27T10:59:00.000Z', AHORA)).toBe('Quedan 59 minutos');
  });

  it('baja a minutos en la última hora', () => {
    expect(remainingLabel('2026-08-27T10:20:00.000Z', AHORA)).toBe('Quedan 20 minutos');
  });

  it('dice que terminó cuando terminó', () => {
    expect(remainingLabel('2026-08-27T09:59:00.000Z', AHORA)).toBe('Terminado');
  });
});

describe('qué paleta toca', () => {
  const temas = ['cafe_medianoche', 'marea_de_tinta', 'nebula', 'pergamino'];

  it('no cambia dentro de la misma hora', () => {
    // Si cambiara en cada pintado, la app parpadearía de un color a otro
    // mientras alguien escribe. Es el fallo que mataría la función entera.
    const inicio = pickRandomTheme(temas, new Date('2026-08-27T10:00:00.000Z'));
    const mitad = pickRandomTheme(temas, new Date('2026-08-27T10:31:11.000Z'));
    const final = pickRandomTheme(temas, new Date('2026-08-27T10:59:59.000Z'));
    expect(mitad).toBe(inicio);
    expect(final).toBe(inicio);
  });

  it('recorre varias paletas a lo largo de la ventana', () => {
    const vistos = new Set<string | null>();
    for (let hora = 0; hora < RANDOM_THEME_HOURS; hora++) {
      vistos.add(pickRandomTheme(temas, new Date(AHORA.getTime() + hora * RANDOM_THEME_ROTATION_MS)));
    }
    // Con cuatro temas y doce horas, ver uno solo significaría que la mezcla
    // no mezcla y el «modo aleatorio» sería un tema fijo con otro nombre.
    expect(vistos.size).toBeGreaterThan(1);
  });

  it('elige siempre de la lista, nunca algo que el escritor no tiene', () => {
    for (let hora = 0; hora < 48; hora++) {
      const elegido = pickRandomTheme(temas, new Date(AHORA.getTime() + hora * RANDOM_THEME_ROTATION_MS));
      expect(temas).toContain(elegido);
    }
  });

  it('sin temas devuelve nulo en vez de inventarse uno', () => {
    expect(pickRandomTheme([], AHORA)).toBeNull();
  });

  it('con un solo tema lo devuelve siempre', () => {
    expect(pickRandomTheme(['nebula'], AHORA)).toBe('nebula');
  });
});

describe('cuándo toca el siguiente cambio', () => {
  it('mide lo que falta para la hora en punto', () => {
    expect(msUntilNextRotation(new Date('2026-08-27T10:45:00.000Z'))).toBe(15 * 60 * 1000);
  });

  it('nunca programa un pase inmediato ni uno en el pasado', () => {
    // Un cero dejaría un `setTimeout(0)` girando en bucle.
    for (const minuto of [0, 1, 30, 59]) {
      const falta = msUntilNextRotation(new Date(`2026-08-27T10:${String(minuto).padStart(2, '0')}:00.000Z`));
      expect(falta).toBeGreaterThan(0);
      expect(falta).toBeLessThanOrEqual(RANDOM_THEME_ROTATION_MS);
    }
  });
});
