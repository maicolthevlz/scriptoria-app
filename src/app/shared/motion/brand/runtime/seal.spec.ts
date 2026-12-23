import { describe, expect, it } from 'vitest';

import { SEAL_DURATION, SEAL_STAGE, dropAt, sealAt } from './seal';

/**
 * El sello del original. Lo que se fija aquí es el **solapamiento** de sus
 * tramos: si se ejecutaran uno tras otro serían cuatro pasos en vez de un
 * gesto, y eso es lo que separa esta pieza de una transición cualquiera.
 */

describe('la secuencia', () => {
  it('empieza vacía', () => {
    const f = sealAt(0);
    expect(f.dropIn).toBe(0);
    expect(f.press).toBe(0);
    expect(f.relief).toBe(0);
  });

  it('termina con el grabado puesto', () => {
    const f = sealAt(SEAL_DURATION);
    expect(f.relief).toBe(1);
    expect(f.label).toBe(1);
    expect(f.press).toBe(0);
  });

  it('la cera cae antes de que baje el cuño', () => {
    // A los 0,42 s la gota ha llegado y el cuño ni ha empezado a presionar.
    expect(sealAt(0.42).dropIn).toBe(1);
    expect(sealAt(0.42).press).toBeLessThan(0.1);
  });

  it('el charco sigue creciendo mientras el cuño ya baja', () => {
    // El solapamiento: si el cuño esperara, sería un paso más y no un gesto.
    const f = sealAt(0.8);
    expect(f.radius).toBeLessThan(sealAt(1.0).radius);
    expect(f.cunoY).toBeLessThan(SEAL_STAGE.cy);
  });

  it('el relieve aparece mientras el cuño se levanta', () => {
    const f = sealAt(1.8);
    expect(f.relief).toBeGreaterThan(0);
    expect(f.relief).toBeLessThan(1);
    expect(f.press).toBeLessThan(1);
  });
});

describe('el golpe', () => {
  it('es un pico y no una curva', () => {
    // Sube en 0,1 s y cae en 0,38. Un golpe, no una transición.
    const antes = sealAt(0.99).impact;
    const pico = sealAt(1.12).impact;
    const despues = sealAt(1.5).impact;
    expect(antes).toBeLessThan(0.05);
    expect(pico).toBeGreaterThan(0.8);
    expect(despues).toBeLessThan(0.05);
  });

  it('sacude el lienzo', () => {
    const f = sealAt(1.1);
    expect(Math.abs(f.shakeX) + Math.abs(f.shakeY)).toBeGreaterThan(0);
  });

  it('y el lienzo queda quieto fuera del golpe', () => {
    expect(Math.abs(sealAt(2.5).shakeX)).toBeLessThan(0.01);
  });

  it('aplasta el charco al presionar', () => {
    // El aplastamiento entra en `blob` y le cambia el contorno.
    expect(sealAt(1.1).pool).not.toBe(sealAt(2.6).pool);
  });
});

describe('la gota', () => {
  it('existe mientras cae', () => {
    expect(dropAt(sealAt(0.2))).not.toBeNull();
  });

  it('desaparece al llegar', () => {
    // Dejarla encima sería una segunda mancha que no existe.
    expect(dropAt(sealAt(0.5))).toBeNull();
  });

  it('se estira al caer', () => {
    expect(dropAt(sealAt(0.35))!.ry).toBeGreaterThan(dropAt(sealAt(0.12))!.ry);
  });
});

describe('el enfriado', () => {
  it('la cera se enfría después del golpe', () => {
    expect(sealAt(1.5).hot).toBeGreaterThan(sealAt(2.5).hot);
    expect(sealAt(2.8).hot).toBe(0);
  });

  it('el brillo recorre el sello al final', () => {
    expect(sealAt(1.9).sheen).toBe(0);
    expect(sealAt(2.85).sheen).toBe(1);
  });
});

describe('lo que no debe romperse', () => {
  it('ningún instante produce números inválidos', () => {
    for (let i = 0; i <= 60; i++) {
      const f = sealAt((i / 60) * SEAL_DURATION);
      expect(JSON.stringify(f)).not.toMatch(/NaN|Infinity|null/u);
    }
  });

  it('el charco siempre es una figura cerrada', () => {
    for (const T of [0.5, 1.1, 2.0, 2.8]) {
      const d = sealAt(T).pool;
      expect(d.startsWith('M ')).toBe(true);
      expect(d.endsWith(' Z')).toBe(true);
    }
  });
});
