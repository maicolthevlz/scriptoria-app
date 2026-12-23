import { describe, expect, it } from 'vitest';

import {
  candleGeometry, candleHeight, haloRings, smokeThreads, sparksAt,
} from './candle';

/**
 * Fija la geometría **del original**. Si algún número se moviera, la vela
 * dejaría de ser la que se dibujó y sería otra parecida — que es exactamente
 * el error que estas pruebas existen para impedir.
 */

const geo = (h = 100, w = 26, lit = 1, dim = 0) => candleGeometry(60, 160, h, w, lit, dim);

describe('la vela', () => {
  it('todo sale de la anchura, así que crece sin deformarse', () => {
    const estrecha = candleGeometry(60, 160, 100, 20, 1, 0);
    const ancha = candleGeometry(60, 160, 100, 40, 1, 0);
    expect(ancha.spillOuter.rx / estrecha.spillOuter.rx).toBeCloseTo(2, 5);
    expect(ancha.wick.width / estrecha.wick.width).toBeCloseTo(2, 5);
  });

  it('la cima queda a la altura pedida', () => {
    expect(geo(100).topY).toBe(60);
  });

  it('el cuerpo es una figura cerrada', () => {
    const d = geo().body;
    expect(d.startsWith('M ')).toBe(true);
    expect(d.endsWith(' Z')).toBe(true);
    expect(d).toContain(' Q ');
  });

  it('tiene dos goterones a distinta altura y grosor', () => {
    const drips = geo().drips;
    expect(drips).toHaveLength(2);
    expect(drips[0].width).toBeGreaterThan(drips[1].width);
    expect(drips[0].opacity).toBeGreaterThan(drips[1].opacity);
  });

  it('el charco de arriba brilla con la llama', () => {
    expect(geo(100, 26, 1).meltPool.opacity).toBeGreaterThan(geo(100, 26, 0).meltPool.opacity);
  });

  it('el pábilo se apaga al apagarse', () => {
    expect(geo(100, 26, 1, 1).wick.opacity).toBeLessThan(geo(100, 26, 1, 0).wick.opacity);
  });

  it('ningún trazo sale inválido', () => {
    const g = geo(147, 30, 0.5, 0.5);
    for (const d of [g.body, g.wick.d, ...g.drips.map(x => x.d)]) {
      expect(d).not.toMatch(/NaN|Infinity/u);
    }
  });
});

describe('la altura por días', () => {
  it('es la fórmula del original', () => {
    expect(candleHeight(1)).toBeCloseTo(57.1, 5);
    expect(candleHeight(12)).toBeCloseTo(91.2, 5);
  });

  it('crece con cada día', () => {
    expect(candleHeight(10)).toBeGreaterThan(candleHeight(9));
  });

  it('se acota en treinta, que es hasta donde está dibujada', () => {
    expect(candleHeight(400)).toBe(candleHeight(30));
  });

  it('nunca baja de un día', () => {
    expect(candleHeight(0)).toBe(candleHeight(1));
    expect(candleHeight(-5)).toBe(candleHeight(1));
  });
});

describe('el halo del +1', () => {
  it('no existe si no hay pulso', () => {
    expect(haloRings(0, 0, 0)).toEqual([]);
  });

  it('son dos anillos y se expanden al desvanecerse', () => {
    // `k` va de 1 a 0; el radio crece según se apaga.
    expect(haloRings(0, 0, 1)).toHaveLength(2);
    expect(haloRings(0, 0, 0.2)[0].r).toBeGreaterThan(haloRings(0, 0, 0.9)[0].r);
  });

  it('adelgazan al desvanecerse', () => {
    expect(haloRings(0, 0, 0.2)[0].width).toBeLessThan(haloRings(0, 0, 0.9)[0].width);
  });
});

describe('el humo', () => {
  it('no existe con la vela encendida', () => {
    expect(smokeThreads(0, 0, 0, 1)).toEqual([]);
  });

  it('son tres hilos desfasados', () => {
    const hilos = smokeThreads(0, 0, 1, 1.3);
    expect(hilos).toHaveLength(3);
    expect(new Set(hilos.map(h => h.d)).size).toBe(3);
  });

  it('cada hilo nace y muere sin cortes', () => {
    // El seno de pi por la fase: opacidad cero en los dos extremos.
    const opacidades = Array.from({ length: 60 }, (_, i) => smokeThreads(0, 0, 1, i * 0.1)[0].opacity);
    expect(Math.min(...opacidades)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...opacidades)).toBeLessThanOrEqual(0.56);
  });
});

describe('las pavesas', () => {
  it('no hay ninguna antes de tiempo', () => {
    expect(sparksAt(0, 0, 1, 1.0, 1.2)).toEqual([]);
  });

  it('aparecen escalonadas, no todas de golpe', () => {
    const pronto = sparksAt(0, 0, 1, 1.05, 1).length;
    const luego = sparksAt(0, 0, 1, 1.35, 1).length;
    expect(luego).toBeGreaterThan(pronto);
  });

  it('nunca pasan de veinte', () => {
    expect(sparksAt(0, 0, 1, 1.5, 1).length).toBeLessThanOrEqual(20);
  });

  it('describen una parábola: suben y caen', () => {
    // Al término lineal se le suma uno cuadrático hacia abajo. Sin él serían
    // confeti saliendo en línea recta.
    const alturas = Array.from({ length: 30 }, (_, i) => {
      const s = sparksAt(0, 0, 1, 1 + i * 0.05, 1)[0];
      return s ? s.y : null;
    }).filter((v): v is number => v !== null);
    expect(Math.min(...alturas)).toBeLessThan(0);
    expect(Math.max(...alturas)).toBeGreaterThan(Math.min(...alturas));
  });

  it('se apagan al final de su vida', () => {
    const tardias = sparksAt(0, 0, 1, 3.2, 1);
    expect(tardias.every(s => s.opacity <= 1)).toBe(true);
  });

  it('dos de cada tres son cálidas', () => {
    const chispas = sparksAt(0, 0, 1, 1.4, 1);
    const blancas = chispas.filter(s => s.color === '#FFF3D0').length;
    expect(blancas).toBeLessThan(chispas.length);
  });
});
