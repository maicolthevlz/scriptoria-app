import { describe, expect, it } from 'vitest';

import {
  BrandFlags,
  EMPTY_BRAND_FLAGS,
  INTRO_COOLDOWN_MS,
  PIECE_DURATION_MS,
  admit,
  flagsAfter,
  isOverlay,
  pieceForAppOpen,
  shouldCelebrateLevel,
  shouldCelebrateStreak,
} from './brand-animation.policy';

/**
 * Casi todo lo que se prueba aquí es que la animación **no** salga. Esa
 * proporción es el diseño: una animación de bienvenida es un regalo la primera
 * vez y un peaje la cuarta, y quien la sufre no puede quitarla.
 */

const flags = (patch: Partial<BrandFlags> = {}): BrandFlags => ({ ...EMPTY_BRAND_FLAGS, ...patch });
const AHORA = 1_700_000_000_000;

describe('al abrir la aplicación', () => {
  it('la primera vez muestra el libro', () => {
    expect(pieceForAppOpen(flags(), AHORA)).toBe('FIRST_TIME');
  });

  it('nunca encadena las dos', () => {
    // Doce segundos de animación como primera impresión de una herramienta de
    // escribir. Después de la primera vez, la bienvenida tiene que esperar.
    const despues = flagsAfter('FIRST_TIME', flags(), AHORA);
    expect(pieceForAppOpen(despues, AHORA + 1000)).toBeNull();
  });

  it('en la siguiente entrada muestra la bienvenida', () => {
    const vista = flags({ hasSeenWelcomeIntro: true, lastIntroShownAt: AHORA - INTRO_COOLDOWN_MS });
    expect(pieceForAppOpen(vista, AHORA)).toBe('WELCOME_INTRO');
  });

  it('calla si no ha pasado el enfriamiento', () => {
    const reciente = flags({ hasSeenWelcomeIntro: true, lastIntroShownAt: AHORA - 60_000 });
    expect(pieceForAppOpen(reciente, AHORA)).toBeNull();
  });

  it('calla justo un milisegundo antes de cumplirse', () => {
    const casi = flags({ hasSeenWelcomeIntro: true, lastIntroShownAt: AHORA - INTRO_COOLDOWN_MS + 1 });
    expect(pieceForAppOpen(casi, AHORA)).toBeNull();
  });

  it('acepta un enfriamiento distinto', () => {
    const hace10min = flags({ hasSeenWelcomeIntro: true, lastIntroShownAt: AHORA - 600_000 });
    expect(pieceForAppOpen(hace10min, AHORA, 300_000)).toBe('WELCOME_INTRO');
    expect(pieceForAppOpen(hace10min, AHORA, 900_000)).toBeNull();
  });

  it('se recupera de un reloj que va hacia atrás', () => {
    // Cambio de zona horaria o de hora de verano: si la última vez cae en el
    // futuro, restar daría negativo y la bienvenida quedaría muda para siempre.
    const futuro = flags({ hasSeenWelcomeIntro: true, lastIntroShownAt: AHORA + 86_400_000 });
    expect(pieceForAppOpen(futuro, AHORA)).toBe('WELCOME_INTRO');
  });

  it('muestra la bienvenida si nunca se anotó la hora', () => {
    // Marca a medias de una versión anterior: mejor enseñarla una vez de más
    // que dejarla apagada sin que nadie sepa por qué.
    expect(pieceForAppOpen(flags({ hasSeenWelcomeIntro: true }), AHORA)).toBe('WELCOME_INTRO');
  });
});

describe('la racha', () => {
  it('se celebra la primera vez que sube', () => {
    expect(shouldCelebrateStreak(1, flags())).toBe(true);
  });

  it('no se celebra dos veces el mismo día', () => {
    // Abrir la app en el móvil y en el portátil no son dos rachas.
    expect(shouldCelebrateStreak(7, flags({ streakLastCelebrated: 7 }))).toBe(false);
  });

  it('se celebra cuando sube de verdad', () => {
    expect(shouldCelebrateStreak(8, flags({ streakLastCelebrated: 7 }))).toBe(true);
  });

  it('no se celebra una racha que baja', () => {
    // Que se apague la vela es otra animación y otra conversación.
    expect(shouldCelebrateStreak(3, flags({ streakLastCelebrated: 9 }))).toBe(false);
  });

  it('no se celebra una racha de cero', () => {
    expect(shouldCelebrateStreak(0, flags())).toBe(false);
  });

  it('no se rompe con un número imposible', () => {
    expect(shouldCelebrateStreak(Number.NaN, flags())).toBe(false);
    expect(shouldCelebrateStreak(-4, flags())).toBe(false);
  });
});

describe('cuando ya hay una sonando', () => {
  it('deja pasar la primera', () => {
    expect(admit('WELCOME_INTRO', null)).toBe('PLAY');
  });

  it('descarta el consejo no pedido', () => {
    // Encolar convertiría un retraso en un secuestro: seis segundos más tres
    // y medio seguidos sin haber pedido ninguno.
    expect(admit('WELCOME_INTRO', 'FIRST_TIME')).toBe('DISCARD');
    expect(admit('STREAK_GROW', 'WELCOME_INTRO')).toBe('DISCARD');
  });

  it('encola el cierre de sesión, que sí lo pediste', () => {
    // Le acabas de dar a «Finalizar sesión»: tragárselo parece que el botón
    // no funcionó.
    expect(admit('SESSION_END', 'WELCOME_INTRO')).toBe('QUEUE');
    expect(admit('SESSION_END', 'FIRST_TIME')).toBe('QUEUE');
  });

  it('no se encola a sí misma', () => {
    expect(admit('SESSION_END', 'SESSION_END')).toBe('DISCARD');
  });

  it('descarta una repetición de lo que ya suena', () => {
    expect(admit('WELCOME_INTRO', 'WELCOME_INTRO')).toBe('DISCARD');
  });
});

describe('las marcas después de mostrar', () => {
  it('la primera vez queda vista y arranca el enfriamiento', () => {
    const despues = flagsAfter('FIRST_TIME', flags(), AHORA);
    expect(despues.hasSeenWelcomeIntro).toBe(true);
    expect(despues.lastIntroShownAt).toBe(AHORA);
  });

  it('la bienvenida reinicia el enfriamiento', () => {
    const antes = flags({ hasSeenWelcomeIntro: true, lastIntroShownAt: AHORA - 99_999_999 });
    expect(flagsAfter('WELCOME_INTRO', antes, AHORA).lastIntroShownAt).toBe(AHORA);
  });

  it('la racha anota el valor celebrado', () => {
    expect(flagsAfter('STREAK_GROW', flags(), AHORA, 12).streakLastCelebrated).toBe(12);
  });

  it('el cierre de sesión no deja marca', () => {
    // Se muestra siempre que se cierre una sesión: no es una novedad, es un
    // acuse de recibo.
    const antes = flags({ hasSeenWelcomeIntro: true, lastIntroShownAt: AHORA - 5 });
    expect(flagsAfter('SESSION_END', antes, AHORA)).toEqual(antes);
  });

  it('omitir cuenta como visto', () => {
    // Quien pulsa «Omitir» dice «ya, gracias». Volver a enseñárselo mañana
    // porque no llegó al final sería no escuchar.
    const omitida = flagsAfter('WELCOME_INTRO', flags(), AHORA);
    expect(pieceForAppOpen(omitida, AHORA + 1000)).toBeNull();
  });
});

describe('la subida de nivel', () => {
  it('se sella al subir', () => {
    expect(shouldCelebrateLevel(2, flags())).toBe(true);
  });

  it('no se sella el nivel uno', () => {
    // Nadie «sube» al nivel uno: se empieza ahí.
    expect(shouldCelebrateLevel(1, flags())).toBe(false);
  });

  it('subir dos de golpe sella solo el último', () => {
    // Del 7 al 9 de una tacada es un sello, no dos animaciones encadenadas.
    expect(shouldCelebrateLevel(9, flags({ levelLastCelebrated: 7 }))).toBe(true);
    const despues = flagsAfter('LEVEL_UP', flags({ levelLastCelebrated: 7 }), AHORA, 9);
    expect(shouldCelebrateLevel(9, despues)).toBe(false);
  });

  it('no se sella dos veces el mismo nivel', () => {
    expect(shouldCelebrateLevel(12, flags({ levelLastCelebrated: 12 }))).toBe(false);
  });

  it('se encola aunque haya otra sonando', () => {
    // La bienvenida sale mañana otra vez; el nivel 12 se alcanza una sola vez.
    // Descartarlo sería quitarle algo que no puede recuperar.
    expect(admit('LEVEL_UP', 'WELCOME_INTRO')).toBe('QUEUE');
  });

  it('no se rompe con un nivel imposible', () => {
    expect(shouldCelebrateLevel(Number.NaN, flags())).toBe(false);
    expect(shouldCelebrateLevel(-3, flags())).toBe(false);
  });
});

describe('la forma de cada pieza', () => {
  it('la vela no ocupa la pantalla', () => {
    // Vive dentro de una tarjeta del home, con sus clics normales.
    expect(isOverlay('STREAK_GROW')).toBe(false);
  });

  it('las otras tres sí', () => {
    for (const piece of ['FIRST_TIME', 'WELCOME_INTRO', 'SESSION_END', 'LEVEL_UP'] as const) {
      expect(isOverlay(piece)).toBe(true);
    }
  });

  it('las duraciones son las del guion de las animaciones', () => {
    // Sacadas de OM_SCENES: si el CSS y esta tabla se separan, el overlay se
    // desmonta antes de acabar o se queda colgado después.
    expect(PIECE_DURATION_MS.FIRST_TIME).toBe(6000);
    expect(PIECE_DURATION_MS.WELCOME_INTRO).toBe(6000);
    expect(PIECE_DURATION_MS.SESSION_END).toBe(3500);
    // Cera 0,6 + Cuño 0,65 + Relieve 0,6 + Enfriar 0,95 = 2,8 s.
    expect(PIECE_DURATION_MS.LEVEL_UP).toBe(2800);
  });
});
