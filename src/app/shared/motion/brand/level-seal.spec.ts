import { describe, expect, it } from 'vitest';

import { RANK_DEFINITIONS } from '../../../domains/gamification/gamification.models';
import { SEAL_RANK_COUNT, sealCaption, sealForLevel } from './level-seal';

/**
 * La animación venía con quince niveles y quince nombres inventados para ella.
 * Scriptoria tiene once rangos repartidos del nivel 1 al 50 y sin tope. Estas
 * pruebas fijan que el sello lee los rangos de verdad y no aquella tabla: un
 * escritor no puede subir a un rango que no aparece en ninguna otra pantalla.
 */

describe('el sello lee los rangos reales', () => {
  it('cubre todos los rangos que existen', () => {
    // Si mañana se añade un rango doce y nadie toca la tabla de ceras, el
    // sello lo pintaría con la cera del once. Mejor que salte aquí.
    expect(SEAL_RANK_COUNT).toBe(11);
  });

  it('nombra el rango, no un nombre inventado', () => {
    expect(sealForLevel(1).rankName).toBe('Aprendiz');
    expect(sealForLevel(4).rankName).toBe('Escriba');
    expect(sealForLevel(12).rankName).toBe('Fabulista');
  });

  it('cada rango tiene su cera y su figura', () => {
    const vistos = RANK_DEFINITIONS.map(rank => sealForLevel(rank.minLevel));
    expect(new Set(vistos.map(seal => seal.figure)).size).toBe(RANK_DEFINITIONS.length);
    expect(vistos.every(seal => /^#[0-9A-Fa-f]{6}$/.test(seal.wax))).toBe(true);
  });

  it('la cera se ennoblece al subir', () => {
    // Rojo abajo, oro arriba: la progresión de material acompaña al ascenso.
    expect(sealForLevel(1).wax).toBe('#B3372E');
    expect(sealForLevel(50).wax).toBe('#D9A94A');
  });
});

describe('el nivel y el rango son cosas distintas', () => {
  it('el número grabado es el nivel', () => {
    expect(sealForLevel(23).level).toBe(23);
  });

  it('varios niveles comparten rango', () => {
    // Del 20 al 24 todos son Urdidor: el emblema se repite, el número no.
    const veinte = sealForLevel(20);
    const veinticuatro = sealForLevel(24);
    expect(veinte.rankName).toBe(veinticuatro.rankName);
    expect(veinte.figure).toBe(veinticuatro.figure);
    expect(veinte.level).not.toBe(veinticuatro.level);
  });

  it('señala cuándo se estrena rango', () => {
    expect(sealForLevel(20).entersNewRank).toBe(true);
    expect(sealForLevel(21).entersNewRank).toBe(false);
  });

  it('y lo dice con otra frase', () => {
    // Pasar de 20 a 21 es avanzar; pasar de 19 a 20 es convertirse en otra cosa.
    expect(sealCaption(sealForLevel(20))).toBe('Ahora eres Urdidor');
    expect(sealCaption(sealForLevel(21))).toContain('Nivel 21');
  });
});

describe('los bordes', () => {
  it('aguanta más allá del nivel 50, que es donde la curva no para', () => {
    // La animación original se quedaba muda pasado el 15.
    const alto = sealForLevel(240);
    expect(alto.rankName).toBe('Estrella Guía');
    expect(alto.level).toBe(240);
    expect(alto.wax).toBeTruthy();
  });

  it('no se rompe con un nivel imposible', () => {
    for (const malo of [0, -7, Number.NaN, Number.POSITIVE_INFINITY]) {
      const seal = sealForLevel(malo);
      expect(seal.level).toBeGreaterThanOrEqual(1);
      expect(seal.rankName).toBeTruthy();
    }
  });

  it('redondea un nivel con decimales', () => {
    expect(sealForLevel(7.8).level).toBe(7);
  });
});
