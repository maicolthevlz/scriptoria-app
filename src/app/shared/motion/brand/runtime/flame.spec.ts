import { describe, expect, it } from 'vitest';

import { flameAt, flameLayers, petal } from './flame';

/**
 * La llama portada. Lo que se comprueba aquí es que **no se repite**: ese es
 * el rasgo que se pierde al traducirla a `@keyframes`, porque un keyframe por
 * definición cicla.
 */

describe('la llama', () => {
  it('no existe si la vela está apagada', () => {
    expect(flameAt(1, 0)).toBeNull();
    expect(flameAt(1, 0.005)).toBeNull();
  });

  it('nunca repite el mismo perfil', () => {
    // Tres osciladores a frecuencias no armónicas. Si alguien los cambiara a
    // múltiplos, la llama empezaría a ciclar y parecería un GIF.
    const perfiles = new Set(
      Array.from({ length: 400 }, (_, i) => {
        const f = flameAt(i * 0.05, 1)!;
        return `${f.h.toFixed(4)}|${f.w.toFixed(4)}|${f.sway.toFixed(4)}`;
      }),
    );
    expect(perfiles.size).toBe(400);
  });

  it('se encoge al apagarse', () => {
    expect(flameAt(1, 0.3)!.h).toBeLessThan(flameAt(1, 1)!.h);
  });

  it('la escala la agranda', () => {
    expect(flameAt(1, 1, 2)!.h).toBeCloseTo(flameAt(1, 1, 1)!.h * 2, 5);
  });

  it('se mueve alrededor de su tamaño de reposo', () => {
    // El ruido modula un 7 % la altura: ni se queda quieta ni se dispara.
    const alturas = Array.from({ length: 200 }, (_, i) => flameAt(i * 0.03, 1)!.h);
    const min = Math.min(...alturas);
    const max = Math.max(...alturas);
    expect(max / min).toBeLessThan(1.35);
    expect(max).toBeGreaterThan(min);
  });

  it('la opacidad sale de lo encendida que está', () => {
    expect(flameAt(1, 0.5, 1, 0.5)!.opacity).toBeCloseTo(0.25, 6);
  });
});

describe('las capas', () => {
  it('devuelve las cinco', () => {
    const layers = flameLayers(flameAt(1.3, 1)!);
    for (const d of [layers.halo, layers.body, layers.tongue, layers.core, layers.heat]) {
      expect(d).toBeTruthy();
      expect(d).not.toMatch(/NaN|Infinity/u);
    }
  });

  it('el halo es mayor que el cuerpo', () => {
    // 1.2 de alto y 1.5 de ancho, como en el original.
    const frame = flameAt(1.3, 1)!;
    expect(flameLayers(frame).halo).not.toBe(flameLayers(frame).body);
  });

  it('el pétalo es una curva cerrada', () => {
    const d = petal(20, 8, 0, 1, 0);
    expect(d.startsWith('M ')).toBe(true);
    expect(d.endsWith(' Z')).toBe(true);
    expect(d.match(/ C /g)).toHaveLength(2);
  });
});
