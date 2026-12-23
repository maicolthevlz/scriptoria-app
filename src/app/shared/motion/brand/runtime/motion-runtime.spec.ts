import { describe, expect, it } from 'vitest';

import { C, Easing, M, animate, blob, clamp01, lerp, rnd } from './motion-runtime';

/**
 * Estas pruebas fijan la **semántica del anfitrión original**, no un diseño
 * mío. Si `animate` no se comporta exactamente así, las piezas portadas se
 * mueven distinto a como las dibujó quien las hizo, y entonces no es una
 * migración sino una versión libre.
 */

describe('un tramo animado', () => {
  const track = animate({ from: 0, to: 100, start: 1, end: 2 });

  it('antes de empezar vale el origen', () => {
    expect(track(0)).toBe(0);
    expect(track(0.999)).toBe(0);
  });

  it('al terminar vale el destino', () => {
    expect(track(2)).toBe(100);
    expect(track(99)).toBe(100);
  });

  it('a mitad va por la mitad, en lineal', () => {
    expect(track(1.5)).toBeCloseTo(50, 5);
  });

  it('un tramo de duración cero salta de golpe', () => {
    // Sin esto habría una división por cero y saldría NaN, que en un atributo
    // SVG deja el elemento sin dibujar y sin decir por qué.
    const instant = animate({ from: 5, to: 9, start: 3, end: 3 });
    expect(instant(2.9)).toBe(5);
    expect(instant(3)).toBe(9);
  });

  it('interpola hacia abajo igual de bien', () => {
    const down = animate({ from: 1, to: 0, start: 0, end: 1 });
    expect(down(0.5)).toBeCloseTo(0.5, 5);
    expect(down(1)).toBe(0);
  });
});

describe('las curvas', () => {
  it('todas empiezan en cero y acaban en uno', () => {
    for (const [name, ease] of Object.entries(Easing)) {
      expect(ease(0), name).toBeCloseTo(0, 6);
      expect(ease(1), name).toBeCloseTo(1, 6);
    }
  });

  it('la cúbica de salida arranca rápida', () => {
    // A un cuarto del tiempo ya ha recorrido más de la mitad.
    expect(Easing.easeOutCubic(0.25)).toBeGreaterThan(0.5);
  });

  it('la cuártica de entrada arranca lenta', () => {
    expect(Easing.easeInQuart(0.5)).toBeLessThan(0.1);
  });

  it('el rebote se pasa de largo', () => {
    // Es lo que le da el «pop»: sin pasarse, es una curva suave más.
    const maximo = Math.max(...Array.from({ length: 100 }, (_, i) => Easing.easeOutBack(i / 99)));
    expect(maximo).toBeGreaterThan(1);
  });

  it('la in-out es simétrica respecto al centro', () => {
    for (const k of [0.1, 0.3, 0.45]) {
      expect(Easing.easeInOutQuart(k) + Easing.easeInOutQuart(1 - k)).toBeCloseTo(1, 6);
    }
  });
});

describe('los atajos que usan las piezas', () => {
  it('cada uno lleva su curva', () => {
    const spec = { from: 0, to: 1, start: 0, end: 1 };
    expect(M.out(spec)(0.25)).toBeCloseTo(Easing.easeOutCubic(0.25), 6);
    expect(M.io(spec)(0.25)).toBeCloseTo(Easing.easeInOutQuart(0.25), 6);
    expect(M.in_(spec)(0.25)).toBeCloseTo(Easing.easeInQuart(0.25), 6);
    expect(M.pop(spec)(0.25)).toBeCloseTo(Easing.easeOutBack(0.25), 6);
  });
});

describe('el ruido', () => {
  it('es determinista', () => {
    // Con azar de verdad, cada fotograma recolocaría las pavesas y saldría
    // nieve de televisor en vez de una animación.
    expect(rnd(3, 7)).toBe(rnd(3, 7));
  });

  it('se queda entre cero y uno', () => {
    for (let i = 0; i < 50; i++) {
      const v = rnd(i, i * 2);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('cambia con la semilla', () => {
    expect(rnd(3, 7)).not.toBe(rnd(3, 8));
  });
});

describe('el charco de cera', () => {
  it('devuelve una curva cerrada', () => {
    const d = blob(100, 100, 40, 10, 1, 0);
    expect(d.startsWith('M ')).toBe(true);
    expect(d.endsWith(' Z')).toBe(true);
  });

  it('tiene una curva por lóbulo', () => {
    expect(blob(0, 0, 10, 8, 1, 0).match(/ C /g)).toHaveLength(8);
  });

  it('no produce números inválidos', () => {
    // Un NaN dentro de un `d` deja el path sin dibujar y sin error visible.
    expect(blob(100, 100, 40, 12, 3, 0.5)).not.toMatch(/NaN|Infinity/u);
  });

  it('el aplastamiento lo ensancha', () => {
    const sin = blob(0, 0, 10, 8, 1, 0);
    const con = blob(0, 0, 10, 8, 1, 1);
    expect(sin).not.toBe(con);
  });
});

describe('los ayudantes', () => {
  it('clamp01 recorta por los dos lados', () => {
    expect(clamp01(-3)).toBe(0);
    expect(clamp01(0.4)).toBe(0.4);
    expect(clamp01(9)).toBe(1);
  });

  it('lerp interpola', () => {
    expect(lerp(10, 20, 0.5)).toBe(15);
  });

  it('la paleta es la del original', () => {
    // Estos valores vienen de las piezas; cambiarlos cambia la marca.
    expect(C.flame).toBe('#FFC24A');
    expect(C.gold).toBe('#D9A94A');
    expect(C.wick).toBe('#3A3129');
  });
});
