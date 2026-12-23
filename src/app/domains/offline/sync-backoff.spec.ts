import { describe, expect, it } from 'vitest';

import { FIRST_DELAY_MS, MAX_DELAY_MS, reconnectDelay, retryDelay, shouldKeepTrying } from './sync-backoff';

describe('reconnect admission', () => {
  it('spreads 1000 initial reconnects across the admission window', () => {
    const delays = Array.from({ length: 1000 }, (_, index) => reconnectDelay(() => index / 999));
    expect(Math.min(...delays)).toBe(500);
    expect(Math.max(...delays)).toBe(5000);
    expect(new Set(delays).size).toBe(1000);
    const firstSecond = delays.filter(delay => delay < 1000).length;
    expect(firstSecond).toBeLessThan(120);
  });
});

/**
 * La espera entre reintentos. Lo que se fija: que crezca, que tenga techo y
 * que no todos reintenten a la vez.
 */

describe('la espera', () => {
  it('empieza corta: una caída de red de diez segundos no cuesta nada', () => {
    expect(retryDelay(0, () => 0.5)).toBe(FIRST_DELAY_MS);
  });

  it('crece al doble', () => {
    const sinAzar = () => 0.5;
    expect(retryDelay(1, sinAzar)).toBe(FIRST_DELAY_MS * 2);
    expect(retryDelay(2, sinAzar)).toBe(FIRST_DELAY_MS * 4);
    expect(retryDelay(3, sinAzar)).toBe(FIRST_DELAY_MS * 8);
  });

  it('con techo, para no dejar el trabajo en el limbo media hora', () => {
    expect(retryDelay(50, () => 0.5)).toBe(MAX_DELAY_MS);
  });

  it('se reparte, para que no reintenten todos a la vez', () => {
    // Si el fallo fue del servidor, una estampida sincronizada volvería a
    // tumbarlo justo cuando se estaba levantando.
    const pronto = retryDelay(3, () => 0);
    const tarde = retryDelay(3, () => 1);
    expect(pronto).toBeLessThan(tarde);
    expect(pronto).toBeGreaterThan(0);
  });

  it('nunca es negativa ni con un intento imposible', () => {
    expect(retryDelay(-5, () => 0)).toBeGreaterThan(0);
  });
});

describe('cuándo dejar de intentarlo', () => {
  it('mientras haya red, se sigue', () => {
    // No hay tope de intentos: el trabajo del escritor no caduca. Lo que se
    // frena es la frecuencia, no el empeño.
    expect(shouldKeepTrying(true)).toBe(true);
  });

  it('sin red no se gasta batería en fallar', () => {
    expect(shouldKeepTrying(false)).toBe(false);
  });
});
